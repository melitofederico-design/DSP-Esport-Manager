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
// Immagini in Pictures/DSP eSport (album "DSP eSport" della Galleria), PDF/Excel/CSV in Download/DSP eSport.
// Da Android 11 un'app può creare file in queste cartelle senza permessi: il sistema li aggiunge da solo
// all'archivio multimediale. Il nome viene ripulito (niente cartelle) e non si sovrascrive mai un file:
// se esiste già si aggiunge " (2)", " (3)"... Restituisce dove è stato salvato.
//
// I byte arrivano "grezzi" (corpo della chiamata) e il nome nell'intestazione x-file-name (codificato
// come negli indirizzi web): prima arrivavano come lista JSON di numeri, enorme per un'immagine, e su
// alcuni telefoni la chiamata non rispondeva più. Il comando è async: non blocca il thread principale.
#[cfg(mobile)]
#[tauri::command]
async fn save_file_android(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_default();
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("il contenuto del file non è arrivato".into());
    };
    write_public_file(std::path::Path::new("/storage/emulated/0"), &name, data)
}

// "%C3%A8" -> "è" (nome del file nell'intestazione)
#[cfg_attr(not(any(mobile, test)), allow(dead_code))]
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = |c: u8| (c as char).to_digit(16);
            if let (Some(h), Some(l)) = (hex(b[i + 1]), hex(b[i + 2])) {
                out.push((h * 16 + l) as u8);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg_attr(not(any(mobile, test)), allow(dead_code))]
fn write_public_file(root: &std::path::Path, name: &str, data: &[u8]) -> Result<String, String> {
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
    let image = matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp");
    let (sub, shown) = if image {
        ("Pictures/DSP eSport", "Galleria, album «DSP eSport»")
    } else {
        ("Download/DSP eSport", "cartella Download › DSP eSport")
    };
    let dir = root.join(sub);
    std::fs::create_dir_all(&dir).map_err(|e| format!("cartella non accessibile ({e})"))?;
    let dot = if ext.is_empty() { String::new() } else { format!(".{ext}") };
    let mut target = dir.join(format!("{stem}{dot}"));
    let mut n = 2;
    while target.exists() {
        target = dir.join(format!("{stem} ({n}){dot}"));
        n += 1;
    }
    std::fs::write(&target, data).map_err(|e| format!("scrittura non riuscita ({e})"))?;
    Ok(shown.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nome_decodificato() {
        assert_eq!(percent_decode("Classifica%20piloti%20F1%20%C3%A8.png"), "Classifica piloti F1 è.png");
        assert_eq!(percent_decode("100%"), "100%");
        assert_eq!(percent_decode("a%zzb"), "a%zzb");
    }

    #[test]
    fn salva_senza_sovrascrivere() {
        let root = std::env::temp_dir().join(format!("dsp-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        assert_eq!(write_public_file(&root, "Gara.png", b"x").unwrap(), "Galleria, album «DSP eSport»");
        assert_eq!(write_public_file(&root, "Gara.png", b"y").unwrap(), "Galleria, album «DSP eSport»");
        assert_eq!(write_public_file(&root, "../Classifica.pdf", b"z").unwrap(), "cartella Download › DSP eSport");
        assert!(root.join("Pictures/DSP eSport/Gara.png").exists());
        assert!(root.join("Pictures/DSP eSport/Gara (2).png").exists());
        assert!(root.join("Download/DSP eSport/..-Classifica.pdf").exists() || root.join("Download/DSP eSport/-Classifica.pdf").exists());
        let _ = std::fs::remove_dir_all(&root);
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

// Aggiornamento: scarica il nuovo installer (link temporaneo dello spazio privato DSP su Supabase),
// lo apre e chiude l'app. Accetta solo indirizzi dello spazio "aggiornamenti".
#[tauri::command]
fn install_update(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let allowed = url.starts_with("https://")
        && url.contains(".supabase.co/storage/v1/object/sign/aggiornamenti/")
        && url.chars().all(|c| c.is_ascii_alphanumeric() || "-._~:/?#[]@!&()*+,;=%".contains(c));
    if !allowed {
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
    builder
        .run(tauri::generate_context!())
        .expect("errore all'avvio di DSP eSport Manager");
}
