//! What an account asks of its saved games and its players, whatever carries the question: HTTP (`api.rs`) or the desktop application's own pipe
//! (`bin/urbanicompta-local.rs`).

use serde_json::{Value, json};

use crate::store::{Store, limits_of, name_of, total_of};

/// A refusal: the HTTP status that says what kind it is, and the reason in words.
pub type Refusal = (u16, String);

pub enum Ask {
    Account,
    Profiles,
    AddProfile,
    DeleteProfile(String),
    Saves,
    Create,
    Read(String),
    Overwrite(String),
    Rename(String),
    Delete(String),
}

fn broken(error: impl ToString) -> Refusal {
    (500, error.to_string())
}

fn refused(status: u16, message: &str) -> Refusal {
    (status, message.to_owned())
}

/// A saved game's turn and content, as a request gives them.
fn content(body: &Value) -> Result<(i64, String), Refusal> {
    let turn = body["turn"].as_i64().ok_or_else(|| refused(400, "no turn"))?;
    if !body["data"].is_object() {
        return Err(refused(400, "no data"));
    }
    Ok((turn, body["data"].to_string()))
}

fn name(body: &Value) -> Result<&str, Refusal> {
    let name = body["name"].as_str().ok_or_else(|| refused(400, "no name"))?;
    name_of(name).ok_or_else(|| refused(400, "a name of 1 to 60 characters is needed"))
}

fn found(found: bool) -> Result<Value, Refusal> {
    if found { Ok(json!({})) } else { Err(refused(404, "no such saved game")) }
}

/// Refuses a saved game there is no place left for.
fn room(store: &Store, pseudo: &str, replaced: Option<&str>, data: &str) -> Result<(), Refusal> {
    if store.fits(pseudo, replaced, data.len(), total_of(pseudo)).map_err(broken)? {
        return Ok(());
    }
    Err(refused(507, "il n'y a plus de place sur le serveur pour cette sauvegarde : supprimez-en une ancienne"))
}

/// Answers what the account `pseudo`, known already, asks. `body`: what the request carries, null when nothing.
pub fn answer(store: &Store, pseudo: &str, ask: &Ask, body: &Value) -> Result<Value, Refusal> {
    let limits = limits_of(pseudo);
    match ask {
        // With what the account may keep, which the pages show the player: null where nothing limits it.
        Ask::Account => Ok(json!({ "pseudo": pseudo, "limits": { "saves": limits.saves, "profiles": limits.profiles, "saveBytes": limits.save_bytes } })),
        Ask::Profiles => Ok(json!({ "profiles": store.profiles(pseudo).map_err(broken)? })),
        Ask::AddProfile => {
            if let Some(most) = limits.profiles
                && store.profiles(pseudo).map_err(broken)?.len() >= most
            {
                return Err((409, format!("ce compte a déjà {most} joueurs : supprimez-en un")));
            }
            match store.add_profile(pseudo, name(body)?).map_err(broken)? {
                true => Ok(json!({})),
                false => Err(refused(409, "a profile of that name exists")),
            }
        }
        Ask::DeleteProfile(profile) => match store.delete_profile(pseudo, profile).map_err(broken)? {
            true => Ok(json!({})),
            false => Err(refused(404, "no such profile")),
        },
        Ask::Saves => {
            let storage = json!({ "used": store.used().map_err(broken)?, "total": total_of(pseudo) });
            Ok(json!({ "saves": store.list(pseudo).map_err(broken)?, "storage": storage }))
        }
        Ask::Create => {
            let (turn, data) = content(body)?;
            if let Some(most) = limits.saves
                && store.list(pseudo).map_err(broken)?.len() >= most
            {
                return Err((409, format!("ce compte a déjà {most} parties : supprimez-en une ou écrivez par-dessus")));
            }
            room(store, pseudo, None, &data)?;
            Ok(json!({ "id": store.create(pseudo, name(body)?, turn, &data).map_err(broken)? }))
        }
        Ask::Read(id) => {
            let data = store.read(pseudo, id).map_err(broken)?.ok_or_else(|| refused(404, "no such saved game"))?;
            Ok(json!({ "data": serde_json::from_str::<Value>(&data).map_err(broken)? }))
        }
        Ask::Overwrite(id) => {
            let (turn, data) = content(body)?;
            room(store, pseudo, Some(id), &data)?;
            found(store.overwrite(pseudo, id, turn, &data).map_err(broken)?)
        }
        Ask::Rename(id) => found(store.rename(pseudo, id, name(body)?).map_err(broken)?),
        Ask::Delete(id) => found(store.delete(pseudo, id).map_err(broken)?),
    }
}
