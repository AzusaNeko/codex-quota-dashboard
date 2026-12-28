use super::*;

// Only migrate dashboard preferences, from a disposable copy of its own storage.
// Do not open or modify the old app's database in place.
pub fn legacy(dir: &Path) -> Value {
    let saved = dir.join("ui-migration-v2.json");
    if saved.exists() {
        return read(&saved);
    }
    let source = dir.join("Local Storage/leveldb");
    let mut result = json!({});
    if !source.join("CURRENT").exists() {
        return result;
    }
    let Ok(tmp) = tempfile::tempdir() else {
        return result;
    };
    let Ok(list) = fs::read_dir(&source) else {
        return result;
    };
    for entry in list.flatten() {
        let name = entry.file_name();
        if name == "LOCK" || !entry.file_type().is_ok_and(|f| f.is_file()) {
            continue;
        }
        if fs::copy(entry.path(), tmp.path().join(name)).is_err() {
            return result;
        }
    }
    let Ok(mut db) = rusty_leveldb::DB::open(tmp.path(), rusty_leveldb::Options::default()) else {
        return result;
    };
    for key in ["quota_fx", "quota-workspaces-v1", "projectUsage.v1"] {
        let Some(raw) = db.get(format!("_file://\0\u{1}{key}").as_bytes()) else {
            continue;
        };
        if raw.is_empty() || raw.len() > 131072 {
            continue;
        }
        let text = if raw[0] == 1 {
            raw[1..].iter().map(|x| *x as char).collect::<String>()
        } else {
            String::from_utf16_lossy(
                &raw[1..]
                    .chunks_exact(2)
                    .map(|x| u16::from_le_bytes([x[0], x[1]]))
                    .collect::<Vec<_>>(),
            )
        };
        if serde_json::from_str::<Value>(&text).is_ok() {
            result[key] = json!(text);
        }
    }
    let _ = fs::write(saved, result.to_string());
    result
}
#[cfg(windows)]
pub fn startup(a: &AppHandle, change: Option<bool>) -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    if a.state::<State>().smoke {
        return false;
    }
    let Ok((key, _)) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
    else {
        return false;
    };
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let cmd = format!("\"{}\" --autostart", exe.display());
    let name = "CodexQuotaDesktop";
    if let Some(enabled) = change {
        if enabled {
            let _ = key.set_value(name, &cmd);
        } else {
            let _ = key.delete_value(name);
        }
    }
    key.get_value::<String, _>(name)
        .is_ok_and(|v| v.eq_ignore_ascii_case(&cmd))
}
#[cfg(target_os = "macos")]
pub fn startup(a: &AppHandle, change: Option<bool>) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    if a.state::<State>().smoke {
        return false;
    }
    let item = a.autolaunch();
    if let Some(enabled) = change {
        let _ = if enabled {
            item.enable()
        } else {
            item.disable()
        };
    }
    item.is_enabled().unwrap_or(false)
}
pub fn notify(a: &AppHandle, data: &Value) {
    let title = data["title"].as_str().unwrap_or(TITLE).to_owned();
    let body = data["body"].as_str().unwrap_or("").to_owned();
    let cmd = data["cmd"].as_str().unwrap_or("show").to_owned();
    let app = a.clone();
    thread::spawn(move || {
        #[cfg(windows)]
        {
            let _ = tauri_winrt_notification::Toast::new("Local.CodexQuota.Desktop")
                .title(&title)
                .text1(&body)
                .sound(None)
                .on_activated(move |_| {
                    expand(&app, &cmd);
                    Ok(())
                })
                .show();
        }
        #[cfg(target_os = "macos")]
        {
            use mac_notification_sys::{Notification, NotificationResponse};
            let _ = mac_notification_sys::set_application("io.github.azusaneko.codexquota");
            if let Ok(NotificationResponse::Click) = Notification::new()
                .title(&title)
                .message(&body)
                .wait_for_click(true)
                .send()
            {
                expand(&app, &cmd)
            }
        }
    });
}
