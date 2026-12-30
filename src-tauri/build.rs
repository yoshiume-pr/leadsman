fn main() {
    // tauri-build は tauri.conf.json と capabilities しか見張らない。これが無いと、アイコンを
    // 差し替えても前回の組み立ての残りが使われ、古いアイコンのままの exe ができる
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
