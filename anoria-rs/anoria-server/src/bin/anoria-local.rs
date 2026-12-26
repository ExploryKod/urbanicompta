//! The program the desktop application starts beside its window (`desktop/main.mjs`), and that ends with it. Its output only carries answers
//! (`local.rs`): what goes wrong is written on the error output, which the application keeps in its log.
//! `anoria-local <catalogs.json> --db <saves.db>`

use std::io::{BufReader, stdin, stdout};

use anoria_server::files::{make_folder_of, read_catalogs};
use anoria_server::local::serve;
use anoria_server::store::Store;

fn main() -> Result<(), String> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let [catalogs, flag, database] = arguments.as_slice() else { return Err("usage: anoria-local <catalogs.json> --db <saves.db>".to_owned()) };
    if flag != "--db" {
        return Err(format!("unknown option {flag}"));
    }
    let catalogs = read_catalogs(catalogs)?;
    make_folder_of(database)?;
    serve(BufReader::new(stdin().lock()), stdout().lock(), &catalogs, &Store::open_local(database)?)
}
