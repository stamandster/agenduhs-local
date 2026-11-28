#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{fs, path::Path};

#[tauri::command]
async fn save_record(
    window: tauri::WebviewWindow,
    filename: String,
    bytes: Vec<u8>,
) -> Result<bool, String> {
    let suggested = Path::new(&filename);
    if suggested.file_name().and_then(|name| name.to_str()) != Some(filename.as_str())
        || filename.len() > 120
        || bytes.len() > 32 * 1024 * 1024
    {
        return Err("This record cannot be saved.".into());
    }
    let (label, extension) = match suggested.extension().and_then(|ext| ext.to_str()) {
        Some("md") => ("Markdown", "md"),
        Some("pdf") => ("PDF", "pdf"),
        Some("docx") => ("Word document", "docx"),
        _ => return Err("Choose Markdown, PDF, or DOCX.".into()),
    };
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_parent(&window)
        .set_title("Save meeting record")
        .set_file_name(filename)
        .add_filter(label, &[extension])
        .save_file()
        .await
    else {
        return Ok(false);
    };
    fs::write(file.path(), bytes).map_err(|error| format!("Could not save the file: {error}"))?;
    Ok(true)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save_record])
        .run(tauri::generate_context!())
        .expect("Could not open Agenduhs Local");
}
