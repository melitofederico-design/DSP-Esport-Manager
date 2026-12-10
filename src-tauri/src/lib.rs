#[cfg(desktop)]
use keyring::Entry;
#[cfg(desktop)]
use tauri_plugin_dialog::DialogExt;

#[cfg(desktop)]
const SERVICE: &str = "it.dspesport.manager";
// Windows Credential Manager accetta ~2500 byte per voce: la sessione (più lunga)
// viene quindi divisa in blocchi da 900 caratteri.
#[cfg(desktop)]
const CHUNK: usize = 900;

#[cfg(desktop)]
fn entry(name: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, name).map_err(|e| e.to_string())
}

#[cfg(desktop)]
#[tauri::command]
fn secret_delete(key: String) -> Result<(), String> {
    if let Ok(count) = entry(&format!("{key}.n"))?.get_password() {
        let n = count.parse::<usize>().unwrap_or(0);
        for i in 0..n {
            let _ = entry(&format!("{key}.{i}"))?.delete_credential();
        }
        let _ = entry(&format!("{key}.n"))?.delete_credential();
    }
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
fn secret_set(key: String, value: String) -> Result<(), String> {
    secret_delete(key.clone())?;
    let chars: Vec<char> = value.chars().collect();
    let chunks: Vec<String> = chars.chunks(CHUNK).map(|c| c.iter().collect()).collect();
    for (i, c) in chunks.iter().enumerate() {
        entry(&format!("{key}.{i}"))?
            .set_password(c)
            .map_err(|e| e.to_string())?;
    }
    entry(&format!("{key}.n"))?
        .set_password(&chunks.len().to_string())
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
fn secret_get(key: String) -> Result<Option<String>, String> {
    let n = match entry(&format!("{key}.n"))?.get_password() {
        Ok(v) => v.parse::<usize>().map_err(|e| e.to_string())?,
        Err(keyring::Error::NoEntry) => return Ok(None),
        Err(e) => return Err(e.to_string()),
    };
    let mut out = String::new();
    for i in 0..n {
        out.push_str(
            &entry(&format!("{key}.{i}"))?
                .get_password()
                .map_err(|e| e.to_string())?,
        );
    }
    Ok(Some(out))
}

// Salva un file esportato (Excel, CSV...) dove sceglie l'utente.
// Il percorso viene SOLO dalla finestra "Salva con nome": l'app non può scrivere altrove.
#[cfg(desktop)]
#[tauri::command]
async fn save_file(app: tauri::AppHandle, name: String, data: Vec<u8>) -> Result<bool, String> {
    let ext = std::path::Path::new(&name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_string();
    let mut dialog = app.dialog().file().set_file_name(&name);
    if !ext.is_empty() {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext.as_str()]);
    }
    match dialog.blocking_save_file() {
        Some(path) => {
            let path = path.into_path().map_err(|e| e.to_string())?;
            std::fs::write(&path, data).map_err(|e| e.to_string())?;
            Ok(true)
        }
        None => Ok(false),
    }
}

// Android: salva un file esportato nelle cartelle pubbliche del telefono, dove lo trovano Galleria e File.
// Immagini in Pictures/DSP eSport, PDF/Excel/CSV in Download/DSP eSport. Da Android 11 un'app può creare
// file in queste cartelle senza permessi. Alcuni telefoni però non aggiungono da soli il file all'archivio
// multimediale (la Galleria non lo vede): dopo il salvataggio lo si fa registrare ad Android (media_scan).
// Il nome viene ripulito (niente cartelle) e non si sovrascrive mai un file:
// se esiste già si aggiunge " (2)", " (3)"... Restituisce dove è stato salvato.
//
// Il file arriva come testo base64: sui telefoni il canale tra app e Android accetta solo testo (JSON),
// i byte "grezzi" non arrivano e una lista JSON di numeri era troppo pesante. Il comando è async: non
// blocca il thread principale (prima, su Android 16, la chiamata restava senza risposta).
#[cfg(mobile)]
#[tauri::command]
async fn save_file_android(name: String, data: String) -> Result<String, String> {
    let bytes = decode_base64(&data)?;
    let (shown, path) = write_public_file(std::path::Path::new("/storage/emulated/0"), &name, &bytes)?;
    // se la registrazione non riesce il file resta comunque salvato (si trova con l'app File)
    // (protetta: un errore imprevisto qui non deve mai far fallire il salvataggio)
    match std::panic::catch_unwind(|| media_scan(&path)) {
        Ok(Ok(())) => {}
        Ok(Err(e)) => eprintln!("registrazione del file nella Galleria non riuscita: {e}"),
        Err(_) => eprintln!("registrazione del file nella Galleria non riuscita (errore imprevisto)"),
    }
    Ok(shown)
}

// Chiede ad Android di registrare il file appena salvato (MediaScannerConnection.scanFile), così
// compare subito nella Galleria (album "DSP eSport") e tra i file recenti.
#[cfg(target_os = "android")]
fn media_scan(path: &std::path::Path) -> Result<(), String> {
    use jni::objects::{JObject, JValue};
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let result = (|| -> jni::errors::Result<()> {
        let context = unsafe { JObject::from_raw(ctx.context().cast()) };
        let string_class = env.find_class("java/lang/String")?;
        let p = env.new_string(path.to_string_lossy())?;
        let paths = env.new_object_array(1, &string_class, &p)?;
        let m = env.new_string(mime_of(path))?;
        let mimes = env.new_object_array(1, &string_class, &m)?;
        env.call_static_method(
            "android/media/MediaScannerConnection",
            "scanFile",
            "(Landroid/content/Context;[Ljava/lang/String;[Ljava/lang/String;Landroid/media/MediaScannerConnection$OnScanCompletedListener;)V",
            &[JValue::Object(&context), JValue::Object(&paths), JValue::Object(&mimes), JValue::Object(&JObject::null())],
        )?;
        Ok(())
    })();
    if result.is_err() && env.exception_check().unwrap_or(false) {
        let _ = env.exception_clear();
    }
    result.map_err(|e| e.to_string())
}

#[cfg(all(mobile, not(target_os = "android")))]
fn media_scan(_path: &std::path::Path) -> Result<(), String> {
    Ok(())
}

#[cfg_attr(not(any(mobile, test)), allow(dead_code))]
fn mime_of(path: &std::path::Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "pdf" => "application/pdf",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "csv" => "text/csv",
        _ => "application/octet-stream",
    }
}

#[cfg_attr(not(any(mobile, test)), allow(dead_code))]
fn decode_base64(data: &str) -> Result<Vec<u8>, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.trim())
        .map_err(|e| format!("contenuto del file non valido ({e})"))?;
    if bytes.is_empty() {
        return Err("il file è vuoto".into());
    }
    Ok(bytes)
}

#[cfg_attr(not(any(mobile, test)), allow(dead_code))]
fn write_public_file(root: &std::path::Path, name: &str, data: &[u8]) -> Result<(String, std::path::PathBuf), String> {
    let clean: String = name
        .chars()
        .map(|c| if "/\\:*?\"<>|".contains(c) || c.is_control() { '-' } else { c })
        .collect::<String>()
        .trim()
        .trim_start_matches('.')
        .to_string();
    let clean = if clean.is_empty() { "DSP.png".to_string() } else { clean };
    let path = std::path::Path::new(&clean);
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let stem = path.file_stem().and_then(|e| e.to_str()).unwrap_or("DSP").to_string();
    // immagini in Immagini › DSP eSport (album della Galleria), gli altri file in Download › DSP eSport
    let image = matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp");
    let (sub, shown) = if image {
        ("Pictures/DSP eSport", "Galleria, album «DSP eSport» (cartella Immagini › DSP eSport)")
    } else {
        ("Download/DSP eSport", "cartella Download › DSP eSport")
    };
    let dir = root.join(sub);
    std::fs::create_dir_all(&dir).map_err(|e| format!("cartella non accessibile ({e})"))?;
    let dot = if ext.is_empty() { String::new() } else { format!(".{ext}") };
    // Mai sovrascrivere: si crea il file solo se il nome è libero, altrimenti " (2)", " (3)"...
    // Su Android un nome può risultare occupato anche se il file non si vede (es. un file di una prova
    // precedente rimasto registrato nella Galleria): il telefono risponde "File exists" e si passa al nome dopo.
    use std::io::Write;
    let mut n = 1;
    let target = loop {
        let candidate = if n == 1 { dir.join(format!("{stem}{dot}")) } else { dir.join(format!("{stem} ({n}){dot}")) };
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&candidate) {
            Ok(mut f) => {
                f.write_all(data).map_err(|e| format!("scrittura non riuscita ({e})"))?;
                break candidate;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && n < 200 => n += 1,
            Err(e) => return Err(format!("scrittura non riuscita ({e})")),
        }
    };
    Ok((shown.to_string(), target))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_del_file() {
        assert_eq!(decode_base64("iVBORw0KGgo=").unwrap(), vec![0x89, b'P', b'N', b'G', 13, 10, 26, 10]);
        assert!(decode_base64("non è base64!").is_err());
        assert!(decode_base64("").is_err());
    }

    #[test]
    fn salva_senza_sovrascrivere() {
        let root = std::env::temp_dir().join(format!("dsp-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        assert_eq!(write_public_file(&root, "Gara.png", b"x").unwrap().0, "Galleria, album «DSP eSport» (cartella Immagini › DSP eSport)");
        assert_eq!(write_public_file(&root, "Gara.png", b"y").unwrap().0, "Galleria, album «DSP eSport» (cartella Immagini › DSP eSport)");
        assert_eq!(write_public_file(&root, "../Classifica.pdf", b"z").unwrap().0, "cartella Download › DSP eSport");
        assert!(root.join("Pictures/DSP eSport/Gara.png").exists());
        assert!(root.join("Pictures/DSP eSport/Gara (2).png").exists());
        // il primo file non viene mai toccato
        assert_eq!(std::fs::read(root.join("Pictures/DSP eSport/Gara.png")).unwrap(), b"x");
        assert!(root.join("Download/DSP eSport/..-Classifica.pdf").exists() || root.join("Download/DSP eSport/-Classifica.pdf").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn indirizzo_aggiornamento() {
        assert!(update_url_allowed("https://abc.supabase.co/storage/v1/object/sign/aggiornamenti/x.exe?token=a.b-c"));
        assert!(!update_url_allowed("https://evil.com/x.supabase.co/storage/v1/object/sign/aggiornamenti/x.exe"));
        assert!(!update_url_allowed("https://abc.supabase.co.evil.com/storage/v1/object/sign/aggiornamenti/x.exe"));
        assert!(!update_url_allowed("https://evil@abc.supabase.co/storage/v1/object/sign/aggiornamenti/x.exe"));
        assert!(!update_url_allowed("http://abc.supabase.co/storage/v1/object/sign/aggiornamenti/x.exe"));
        assert!(!update_url_allowed("https://abc.supabase.co/storage/v1/object/sign/altro/x.exe"));
        assert!(!update_url_allowed("https://abc.supabase.co/storage/v1/object/sign/aggiornamenti/x'.exe"));
    }

    #[test]
    fn tipo_del_file() {
        assert_eq!(mime_of(std::path::Path::new("a/Gara.PNG")), "image/png");
        assert_eq!(mime_of(std::path::Path::new("Classifica.pdf")), "application/pdf");
        assert_eq!(mime_of(std::path::Path::new("x")), "application/octet-stream");
    }
}

// Apre un indirizzo web (Twitch, Discord...) nel browser predefinito. Solo https.
#[tauri::command]
fn open_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if !url.starts_with("https://") || url.chars().any(|c| c.is_whitespace()) {
        return Err("Indirizzo non valido".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

// L'indirizzo deve essere proprio dello spazio "aggiornamenti" di Supabase: il server (la parte prima
// della prima "/") deve finire con ".supabase.co". Prima bastava che la scritta comparisse in un punto
// qualsiasi dell'indirizzo (es. https://altro-sito.com/x.supabase.co/storage/...).
fn update_url_allowed(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let Some((host, path)) = rest.split_once('/') else { return false };
    let host_ok = host.ends_with(".supabase.co")
        && host.len() > ".supabase.co".len()
        && host.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.');
    host_ok
        && path.starts_with("storage/v1/object/sign/aggiornamenti/")
        && url.chars().all(|c| c.is_ascii_alphanumeric() || "-._~:/?#[]@!&()*+,;=%".contains(c))
}

// Aggiornamento: scarica il nuovo installer (link temporaneo dello spazio privato DSP su Supabase),
// lo apre e chiude l'app. Accetta solo indirizzi dello spazio "aggiornamenti".
#[tauri::command]
fn install_update(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !update_url_allowed(&url) {
        return Err("Indirizzo dell'aggiornamento non valido".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let script = format!(
            "$ErrorActionPreference='Stop'; $p = Join-Path $env:TEMP 'DSP-eSport-Manager-aggiornamento.exe'; \
             try {{ Invoke-WebRequest -Uri '{url}' -OutFile $p -UseBasicParsing; Start-Process -FilePath $p }} \
             catch {{ Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('Download dell''aggiornamento non riuscito. Riapri DSP eSport Manager e riprova.', 'DSP eSport Manager') | Out-Null }}"
        );
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
        // chiude l'app così l'installer può sostituire i file
        app.exit(0);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Err("Aggiornamento automatico disponibile solo su Windows".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![secret_get, secret_set, secret_delete, save_file, open_url, install_update]);
    // Android: apertura di indirizzi web e salvataggio dei file esportati (il resto lo fa l'app web dentro la WebView)
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![open_url, save_file_android]);
    // Android: notifiche push agli amministratori (Firebase)
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_notifications::init());
    builder
        .run(tauri::generate_context!())
        .expect("errore all'avvio di DSP eSport Manager");
}
