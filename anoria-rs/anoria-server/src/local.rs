//! The desktop application's side of the game: one player at home, no network. The window's program (`desktop/main.mjs`) writes requests on the
//! input and reads the answers on the output, one after another, each made of a line of JSON and the bytes it announces:
//! - in: `{"method":"GET","path":["saves","<id>"],"length":0}`, then `length` bytes of JSON;
//! - out: `{"status":200,"length":…}`, then `length` bytes: JSON, or the reason of a refusal in plain text.
//!
//! The paths are those of the server (`api.rs`), and `game`, which carries the messages the server takes on its WebSocket (`protocol.rs`).

use std::io::{BufRead, Read, Write};

use serde_json::{Value, json};

use crate::account::{Ask, Refusal, answer};
use crate::protocol::{Conversation, ready, refused};
use crate::store::{LOCAL, Store, limits_of};

fn ask_of(method: &str, path: &[&str]) -> Option<Ask> {
    Some(match (method, path) {
        ("GET", ["session"]) => Ask::Account,
        ("GET", ["profiles"]) => Ask::Profiles,
        ("POST", ["profiles"]) => Ask::AddProfile,
        ("DELETE", ["profiles", name]) => Ask::DeleteProfile((*name).to_owned()),
        ("GET", ["saves"]) => Ask::Saves,
        ("POST", ["saves"]) => Ask::Create,
        ("GET", ["saves", id]) => Ask::Read((*id).to_owned()),
        ("PUT", ["saves", id]) => Ask::Overwrite((*id).to_owned()),
        ("PATCH", ["saves", id]) => Ask::Rename((*id).to_owned()),
        ("DELETE", ["saves", id]) => Ask::Delete((*id).to_owned()),
        _ => return None,
    })
}

struct Local<'a> {
    catalogs: &'a Value,
    store: &'a Store,
    conversation: Conversation,
}

impl Local<'_> {
    /// One message of the game. A page that opens starts with `resume`, as it does on a server: whatever game was held is over.
    fn game(&mut self, message: &str) -> Result<Value, Refusal> {
        let resumes = message.len() < 1024 && serde_json::from_str::<Value>(message).is_ok_and(|command| command["type"] == "resume");
        if resumes {
            self.conversation = Conversation::new().map_err(|error| (500, error))?;
            return Ok(ready(limits_of(LOCAL).message_bytes));
        }
        if !self.conversation.is_open() && !message.contains("\"open\"") {
            return Ok(refused("unknown_command", "open a game first"));
        }
        Ok(self.conversation.hear(self.catalogs, message))
    }

    fn reply(&mut self, header: &Value, body: &[u8]) -> Result<Value, Refusal> {
        let method = header["method"].as_str().ok_or((400, "no method".to_owned()))?;
        let path: Vec<&str> = header["path"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
        let text = std::str::from_utf8(body).map_err(|error| (400, error.to_string()))?;
        if (method, path.as_slice()) == ("POST", ["game"].as_slice()) {
            return self.game(text);
        }
        let ask = ask_of(method, &path).ok_or_else(|| (404, format!("no such request: {method} {path:?}")))?;
        let body = if text.is_empty() { Value::Null } else { serde_json::from_str(text).map_err(|error| (400, error.to_string()))? };
        answer(self.store, LOCAL, &ask, &body)
    }
}

/// Answers the requests until the input ends, which it does when the window's program stops, however it stops.
pub fn serve(mut input: impl BufRead, mut output: impl Write, catalogs: &Value, store: &Store) -> Result<(), String> {
    let broken = |error: std::io::Error| format!("the window's program is not heard any more: {error}");
    let mut local = Local { catalogs, store, conversation: Conversation::new()? };
    loop {
        let mut line = String::new();
        if input.read_line(&mut line).map_err(broken)? == 0 {
            return Ok(());
        }
        let header: Value = serde_json::from_str(&line).map_err(|error| format!("not a request: {error}"))?;
        let length = header["length"].as_u64().ok_or("a request does not say its length")?;
        let mut body = Vec::new();
        if input.by_ref().take(length).read_to_end(&mut body).map_err(broken)? as u64 != length {
            return Err("a request was cut short".to_owned());
        }
        let (status, reply) = match local.reply(&header, &body) {
            Ok(reply) => (200, reply.to_string()),
            Err((status, reason)) => (status, reason),
        };
        writeln!(output, "{}", json!({ "status": status, "length": reply.len() })).map_err(broken)?;
        output.write_all(reply.as_bytes()).map_err(broken)?;
        output.flush().map_err(broken)?;
    }
}
