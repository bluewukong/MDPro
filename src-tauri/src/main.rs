// 发布版本不显示控制台窗口；调试版本保留，便于查看日志。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    mdpro_lib::run()
}
