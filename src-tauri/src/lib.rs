#[cfg(target_os = "android")]
use tauri::Manager;

#[tauri::command]
async fn allow_local_pairing(_app: tauri::AppHandle) -> Result<bool, String> {
    #[cfg(target_os = "android")]
    {
        let handle = _app.state::<tauri::plugin::PluginHandle<tauri::Wry>>();
        return handle
            .run_mobile_plugin_async("requestLocalNetwork", ())
            .await
            .map_err(|error| error.to_string());
    }
    #[cfg(not(target_os = "android"))]
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "android")]
    let builder = builder.plugin(
        tauri::plugin::Builder::<tauri::Wry>::new("local-network")
            .setup(|app, api| {
                let handle =
                    api.register_android_plugin("com.agenduhs.local", "LocalNetworkPlugin")?;
                app.manage(handle);
                Ok(())
            })
            .build(),
    );
    builder
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![allow_local_pairing])
        .run(tauri::generate_context!())
        .expect("Could not open Agenduhs Local");
}
