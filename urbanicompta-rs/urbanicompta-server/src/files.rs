//! The files a game is loaded from.

use urbanicompta_core::import::line_from_json;
use urbanicompta_core::journal::Journal;
use serde_json::Value;

pub fn read(path: &str) -> Result<Value, String> {
    let file = std::fs::read(path).map_err(|error| format!("cannot read {path}: {error}"))?;
    serde_json::from_slice(&file).map_err(|error| format!("{path} is no JSON: {error}"))
}

/// The catalogs `pnpm catalog:export` writes: a versioned document, an unknown shape is refused.
pub fn read_catalogs(path: &str) -> Result<Value, String> {
    let mut export = read(path).map_err(|error| format!("{error}. Export the catalogs first: pnpm catalog:export"))?;
    if export["version"] != 1 {
        return Err(format!("{path} is not a catalog export of version 1: run `pnpm catalog:export`"));
    }
    Ok(export["catalogs"].take())
}

/// Makes the folder a database is kept in.
pub fn make_folder_of(database: &str) -> Result<(), String> {
    match std::path::Path::new(database).parent().filter(|folder| !folder.as_os_str().is_empty()) {
        Some(folder) => std::fs::create_dir_all(folder).map_err(|error| format!("cannot create {}: {error}", folder.display())),
        None => Ok(()),
    }
}

/// Adds a file's lines: a journal export of the game (`entries`) or a reference of the days played (`lines`).
pub fn load(journal: &mut Journal, path: &str) -> Result<(), String> {
    let export = read(path)?;
    let lines = export["entries"].as_array().or_else(|| export["lines"].as_array()).ok_or_else(|| format!("no `entries` nor `lines` in {path}"))?;
    for line in lines {
        if !journal.record(line_from_json(line)?) {
            return Err(format!("a business key written twice, in {path}: {line}"));
        }
    }
    Ok(())
}
