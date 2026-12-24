mod commands;
mod error;
mod fs;
mod state;
mod watcher;

use commands::{DirScope, DocRegistry};
use std::path::Path;
use state::AppState;
use tauri::{Emitter, Manager};

/// 启动参数中携带的文档路径（双击文件关联、命令行打开）。
pub struct StartupPath(pub Option<String>);

/// 从参数列表中挑出第一个存在且可阅读的文档。
fn find_document_arg<I: IntoIterator<Item = String>>(args: I) -> Option<String> {
    args.into_iter().find(|arg| {
        fs::has_viewable_ext(arg) && Path::new(arg).is_file()
    })
}

fn startup_document() -> Option<String> {
    find_document_arg(std::env::args().skip(1))
}

pub fn run() {
    tauri::Builder::default()
        // 单实例必须最先注册：第二个实例把文件路径转交给已运行窗口（PRD FR-10）。
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(path) = find_document_arg(argv.into_iter().skip(1)) {
                let _ = app.emit("open-file", path);
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(DocRegistry::new())
        .manage(DirScope::new())
        .manage(watcher::DocWatcher::new())
        .setup(|app| {
            // 用系统应用数据目录（Windows 为 %APPDATA%\com.mdpro.reader，
            // macOS 为 ~/Library/Application Support/com.mdpro.reader）。
            let dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir());
            app.manage(AppState::load(dir));
            app.manage(StartupPath(startup_document()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::open_document,
            commands::reload_document,
            commands::open_external,
            commands::get_startup_path,
            commands::list_directory,
            commands::get_bootstrap_state,
            commands::save_settings,
            commands::save_reading_state,
            commands::remove_recent,
            commands::release_document_dir,
            commands::get_latest_release,
            watcher::start_watch,
            watcher::stop_watch
        ])
        .run(tauri::generate_context!())
        .expect("启动 MDPro 失败");
}
