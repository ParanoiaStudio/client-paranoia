//! Détection des instances Minecraft déjà présentes sur la machine
//! (launcher officiel, Prism, MultiMC, etc.).
//!
//! Sert à l'import des touches : la commande `get_detected_profiles` renvoie
//! pour chaque instance trouvée le chemin de son `options.txt`.

use serde::Serialize;
use std::env;
use std::fs;
use std::path::Path;

#[derive(Serialize)]
pub struct DetectedProfile {
    pub id: String,
    pub label: String,
    pub options_path: String,
    pub launcher: String,
}

#[tauri::command]
pub async fn get_detected_profiles() -> Result<Vec<DetectedProfile>, String> {
    let mut profiles = Vec::new();

    let appdata = env::var("APPDATA").unwrap_or_default();
    let userprofile = env::var("USERPROFILE").unwrap_or_default();
    let home = env::var("HOME").unwrap_or_default();
    let xdg_data = env::var("XDG_DATA_HOME").unwrap_or_else(|_| {
        if !home.is_empty() {
            format!("{}/.local/share", home)
        } else {
            String::new()
        }
    });

    let mut mc_dirs = Vec::new();
    if !appdata.is_empty() {
        mc_dirs.push(Path::new(&appdata).join(".minecraft"));
    }
    if !home.is_empty() {
        mc_dirs.push(Path::new(&home).join(".minecraft"));
        mc_dirs.push(Path::new(&home).join(".var/app/com.mojang.Minecraft/.minecraft"));
        mc_dirs.push(Path::new(&home).join("Library/Application Support/minecraft"));
    }

    for mc_dir in &mc_dirs {
        let profiles_json = mc_dir.join("launcher_profiles.json");
        if profiles_json.exists() {
            if let Ok(content) = fs::read_to_string(&profiles_json) {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&content) {
                    if let Some(profs) = v.get("profiles").and_then(|p| p.as_object()) {
                        for (k, v) in profs {
                            let name = v.get("name").and_then(|n| n.as_str()).unwrap_or(k);
                            let options_path = mc_dir.join("options.txt");
                            if options_path.exists() {
                                let prof_id = format!("official_{}", k);
                                if !profiles.iter().any(|p: &DetectedProfile| p.id == prof_id) {
                                    profiles.push(DetectedProfile {
                                        id: prof_id,
                                        label: format!("Launcher Officiel : {}", name),
                                        options_path: options_path.to_string_lossy().into_owned(),
                                        launcher: "Minecraft Official Launcher".to_string(),
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let mut prism_dirs = Vec::new();
    if !appdata.is_empty() {
        prism_dirs.push(Path::new(&appdata).join("PrismLauncher").join("instances"));
    }
    if !xdg_data.is_empty() {
        prism_dirs.push(Path::new(&xdg_data).join("PrismLauncher").join("instances"));
    }
    if !home.is_empty() {
        prism_dirs.push(Path::new(&home).join(".var/app/org.prismlauncher.PrismLauncher/data/PrismLauncher/instances"));
        prism_dirs.push(Path::new(&home).join("Library/Application Support/PrismLauncher/instances"));
    }

    for prism_dir in &prism_dirs {
        if prism_dir.exists() {
            if let Ok(entries) = fs::read_dir(prism_dir) {
                for entry in entries.flatten() {
                    let instance_dir = entry.path();
                    let mc_dir = instance_dir.join(".minecraft");
                    let options_path = mc_dir.join("options.txt");
                    if options_path.exists() {
                        let name = entry.file_name().to_string_lossy().into_owned();
                        let prof_id = format!("prism_{}", name);
                        if !profiles.iter().any(|p: &DetectedProfile| p.id == prof_id) {
                            profiles.push(DetectedProfile {
                                id: prof_id,
                                label: format!("Prism Launcher : {}", name),
                                options_path: options_path.to_string_lossy().into_owned(),
                                launcher: "Prism Launcher".to_string(),
                            });
                        }
                    }
                }
            }
        }
    }

    let mut modrinth_dirs = Vec::new();
    if !appdata.is_empty() {
        modrinth_dirs.push(Path::new(&appdata).join("ModrinthApp").join("profiles"));
    }
    if !xdg_data.is_empty() {
        modrinth_dirs.push(Path::new(&xdg_data).join("ModrinthApp").join("profiles"));
    }
    if !home.is_empty() {
        modrinth_dirs.push(Path::new(&home).join(".var/app/com.modrinth.ModrinthApp/data/ModrinthApp/profiles"));
        modrinth_dirs.push(Path::new(&home).join("Library/Application Support/ModrinthApp/profiles"));
    }

    for modrinth_dir in &modrinth_dirs {
        if modrinth_dir.exists() {
            if let Ok(entries) = fs::read_dir(modrinth_dir) {
                for entry in entries.flatten() {
                    let profile_dir = entry.path();
                    let options_path = profile_dir.join("options.txt");
                    if options_path.exists() {
                        let name = entry.file_name().to_string_lossy().into_owned();
                        let prof_id = format!("modrinth_{}", name);
                        if !profiles.iter().any(|p: &DetectedProfile| p.id == prof_id) {
                            profiles.push(DetectedProfile {
                                id: prof_id,
                                label: format!("Modrinth App : {}", name),
                                options_path: options_path.to_string_lossy().into_owned(),
                                launcher: "Modrinth App".to_string(),
                            });
                        }
                    }
                }
            }
        }
    }

    let mut curse_dirs = Vec::new();
    if !userprofile.is_empty() {
        curse_dirs.push(Path::new(&userprofile).join("curseforge").join("minecraft").join("Instances"));
    }
    if !home.is_empty() {
        curse_dirs.push(Path::new(&home).join("curseforge").join("minecraft").join("Instances"));
        curse_dirs.push(Path::new(&home).join("Documents/curseforge/minecraft/Instances"));
    }

    for curse_dir in &curse_dirs {
        if curse_dir.exists() {
            if let Ok(entries) = fs::read_dir(curse_dir) {
                for entry in entries.flatten() {
                    let instance_dir = entry.path();
                    let options_path = instance_dir.join("options.txt");
                    if options_path.exists() {
                        let name = entry.file_name().to_string_lossy().into_owned();
                        let prof_id = format!("curseforge_{}", name);
                        if !profiles.iter().any(|p: &DetectedProfile| p.id == prof_id) {
                            profiles.push(DetectedProfile {
                                id: prof_id,
                                label: format!("CurseForge : {}", name),
                                options_path: options_path.to_string_lossy().into_owned(),
                                launcher: "CurseForge App".to_string(),
                            });
                        }
                    }
                }
            }
        }
    }

    let mut lunar_dirs = Vec::new();
    if !userprofile.is_empty() {
        lunar_dirs.push(Path::new(&userprofile).join(".lunarclient"));
    }
    if !home.is_empty() {
        lunar_dirs.push(Path::new(&home).join(".lunarclient"));
    }

    for lunar_dir in &lunar_dirs {
        let lunar_options_1 = lunar_dir
            .join("offline")
            .join("multiver")
            .join("options.txt");
        let lunar_options_2 = lunar_dir.join("settings").join("game").join("options.txt");

        let valid_lunar_options = if lunar_options_1.exists() {
            Some(lunar_options_1)
        } else if lunar_options_2.exists() {
            Some(lunar_options_2)
        } else {
            None
        };

        if let Some(opts) = valid_lunar_options {
            if !profiles.iter().any(|p: &DetectedProfile| p.id == "lunar_default") {
                profiles.push(DetectedProfile {
                    id: "lunar_default".to_string(),
                    label: "Lunar Client".to_string(),
                    options_path: opts.to_string_lossy().into_owned(),
                    launcher: "Lunar Client".to_string(),
                });
            }
            break;
        }
    }

    let mut feather_dirs = Vec::new();
    if !appdata.is_empty() {
        feather_dirs.push(Path::new(&appdata).join(".feather"));
    }
    if !home.is_empty() {
        feather_dirs.push(Path::new(&home).join(".feather"));
    }

    for feather_dir in &feather_dirs {
        let feather_options = feather_dir.join("user-profile").join("options.txt");
        if feather_options.exists() {
            if !profiles.iter().any(|p: &DetectedProfile| p.id == "feather_default") {
                profiles.push(DetectedProfile {
                    id: "feather_default".to_string(),
                    label: "Feather Client".to_string(),
                    options_path: feather_options.to_string_lossy().into_owned(),
                    launcher: "Feather Client".to_string(),
                });
            }
            break;
        }
    }

    let instance_launchers = [
        ("MultiMC", "MultiMC", "instances"),
        ("PrismLauncher", "Prism Launcher", "instances"),
        ("PolyMC", "PolyMC", "instances"),
        ("UltimMC", "UltimMC", "instances"),
        ("ManyMC", "ManyMC", "instances"),
        ("FjordLauncher", "Fjord Launcher", "instances"),
        ("ShatteredPrism", "Shattered Prism", "instances"),
        ("ATLauncher", "ATLauncher", "Instances"),
        ("ATLauncher", "ATLauncher", "instances"),
        ("gdlauncher_next", "GDLauncher", "instances"),
        ("gdlauncher_carbon", "GDLauncher", "instances"),
        ("GDLauncher", "GDLauncher", "instances"),
        (".technic", "Technic", "modpacks"),
        (".ftba", "FTB App", "instances"),
        ("ftb-app", "FTB App", "instances"),
    ];

    let mut base_dirs = Vec::new();
    if !appdata.is_empty() {
        base_dirs.push(Path::new(&appdata).to_path_buf());
    }
    if !xdg_data.is_empty() {
        base_dirs.push(Path::new(&xdg_data).to_path_buf());
    }
    if !home.is_empty() {
        base_dirs.push(Path::new(&home).to_path_buf());
        base_dirs.push(Path::new(&home).join("Library/Application Support"));
    }
    if !userprofile.is_empty() {
        base_dirs.push(Path::new(&userprofile).to_path_buf());
    }

    for base_dir in &base_dirs {
        for (dir_name, launcher_name, instances_sub) in instance_launchers.iter() {
            let instances_dir = base_dir.join(dir_name).join(instances_sub);
            if !instances_dir.exists() {
                continue;
            }
            let Ok(entries) = fs::read_dir(&instances_dir) else {
                continue;
            };

            for entry in entries.flatten() {
                let instance_dir = entry.path();
                if !instance_dir.is_dir() {
                    continue;
                }

                let options_path = [".minecraft", "minecraft", ""]
                    .iter()
                    .map(|sub| instance_dir.join(sub).join("options.txt"))
                    .find(|p| p.exists());
                let Some(options_path) = options_path else {
                    continue;
                };

                let path_str = options_path.to_string_lossy().into_owned();
                if profiles.iter().any(|p: &DetectedProfile| p.options_path == path_str) {
                    continue;
                }

                let name = entry.file_name().to_string_lossy().into_owned();
                let prof_id = format!("{}_{}_{}", dir_name, instances_sub, name);
                if profiles.iter().any(|p: &DetectedProfile| p.id == prof_id) {
                    continue;
                }
                profiles.push(DetectedProfile {
                    id: prof_id,
                    label: format!("{} : {}", launcher_name, name),
                    options_path: path_str,
                    launcher: launcher_name.to_string(),
                });
            }
        }
    }

    Ok(profiles)
}
