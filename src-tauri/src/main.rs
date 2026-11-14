// Evita la finestra di console su Windows nella versione finale
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    dsp_esport_manager_lib::run()
}
