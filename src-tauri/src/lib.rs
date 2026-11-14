use keyring::Entry;

const SERVICE: &str = "it.dspesport.manager";
// Windows Credential Manager accetta ~2500 byte per voce: la sessione (più lunga)
// viene quindi divisa in blocchi da 900 caratteri.
const CHUNK: usize = 900;

fn entry(name: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, name).map_err(|e| e.to_string())
}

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![secret_get, secret_set, secret_delete])
        .run(tauri::generate_context!())
        .expect("errore all'avvio di DSP eSport Manager");
}
