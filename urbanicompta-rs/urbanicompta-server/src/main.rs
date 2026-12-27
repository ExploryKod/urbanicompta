//! The server: keeps the accounts and their saved games in SQLite (`api.rs`, `store.rs`), and plays the days of the game each player opens on a
//! WebSocket (`protocol.rs`). From `urbanicompta-rs/`:
//! - `cargo run -p urbanicompta-server -- <catalogs.json> --db <saves.db> --origin <page address> [--origin ...]` serves;
//! - `cargo run -p urbanicompta-server -- account <pseudo> --db <saves.db>` makes an account (or changes its password), the password read from the input.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use urbanicompta_server::api::{Saves, routes, session_token};
use urbanicompta_server::files::{make_folder_of, read_catalogs};
use urbanicompta_server::protocol::{Conversation, VERSION, ready, refused};
use urbanicompta_server::store::{DEMO, Limits, Store, limits_of};
use axum::Router;
use axum::extract::State;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::http::header::ORIGIN;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use serde_json::Value;
use tokio::sync::Semaphore;

const ADDRESS: &str = "127.0.0.1:3000";
const USAGE: &str = "usage: urbanicompta-server <catalogs.json> --db <saves.db> --origin <page address> [--origin ...]\n       urbanicompta-server account <pseudo> --db <saves.db>";
/// The demonstration games open at once, for everyone together.
const DEMO_GAMES: usize = 3;
/// What a socket with no open session may send: enough to be told to log in.
const MAX_STRANGER_MESSAGE: usize = 4 * 1024;
/// How long a new connection has to say who it is.
const LOGIN_TIMEOUT: Duration = Duration::from_secs(10);

struct Server {
    catalogs: Value,
    saves: Saves,
    /// The pages that may open the socket.
    origins: Vec<String>,
    /// The places left for demonstration games.
    demo_games: Arc<Semaphore>,
}

type Shared = Arc<Server>;

/// A browser says which page opens the socket: only the ones the server was given are let in. A program that is no browser says nothing.
fn allowed(origins: &[String], headers: &HeaderMap) -> bool {
    let Some(origin) = headers.get(ORIGIN) else { return true };
    origin.to_str().is_ok_and(|origin| origins.iter().any(|known| known == origin))
}

/// The largest message this account may send.
fn largest_message(pseudo: &str) -> usize {
    limits_of(pseudo).message_bytes.expect("every account of the server has its limits: only the desktop application's player has none")
}

/// The game's messages over a WebSocket: one answer for each command received, once the player is known.
async fn socket(upgrade: WebSocketUpgrade, headers: HeaderMap, State(server): State<Shared>) -> Response {
    if !allowed(&server.origins, &headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    // Who it is comes with the upgrade, in the session's cookie: a stranger is heard just enough to be refused.
    let known = match session_token(&headers) {
        Some(token) => match server.saves.lock().map_err(|error| error.to_string()).and_then(|store| store.resume(token)) {
            Ok(pseudo) => pseudo,
            Err(error) => {
                eprintln!("a session was not read: {error}");
                return StatusCode::INTERNAL_SERVER_ERROR.into_response();
            }
        },
        None => None,
    };
    // The connection takes somewhat more than the account's limit, so that a game just over it is told why instead of being cut.
    let largest = known.as_deref().map_or(MAX_STRANGER_MESSAGE, |pseudo| largest_message(pseudo) / 2 * 3);
    upgrade.max_message_size(largest).max_frame_size(largest).on_upgrade(move |socket| converse(socket, server, known))
}

/// The first message, `{"type":"resume"}`: refused when the socket was not opened with an open session.
fn welcome(known: bool, message: &str) -> Result<(), Value> {
    let command: Value = serde_json::from_str(message).map_err(|error| refused("malformed", error.to_string()))?;
    if command["version"].as_u64() != Some(VERSION) {
        return Err(refused("unknown_version", format!("this server speaks version {VERSION}")));
    }
    if command["type"] != "resume" || !known {
        return Err(refused("bad_login", "log in first"));
    }
    Ok(())
}

async fn send(socket: &mut WebSocket, message: Value) -> bool {
    socket.send(Message::Text(message.to_string().into())).await.is_ok()
}

async fn receive(socket: &mut WebSocket) -> Option<String> {
    while let Some(Ok(message)) = socket.recv().await {
        if let Message::Text(text) = message {
            return Some(text.to_string());
        }
    }
    None
}

/// The next game or command of an open session; none when the client is gone, stayed silent too long, or sent more than its account may
/// (which it is told).
async fn heard(socket: &mut WebSocket, limits: &Limits, largest: usize) -> Option<String> {
    let message = match limits.idle {
        Some(idle) => tokio::time::timeout(idle, receive(socket)).await.ok()??,
        None => receive(socket).await?,
    };
    if message.len() > largest {
        let most = largest / (1024 * 1024);
        send(socket, refused("too_large", format!("cette partie dépasse la taille permise à ce compte ({most} Mo)"))).await;
        return None;
    }
    Some(message)
}

async fn converse(mut socket: WebSocket, server: Shared, known: Option<String>) {
    let Ok(Some(first)) = tokio::time::timeout(LOGIN_TIMEOUT, receive(&mut socket)).await else { return };
    if let Err(refusal) = welcome(known.is_some(), &first) {
        send(&mut socket, refusal).await;
        return;
    }
    // A stranger was refused just above.
    let Some(pseudo) = known else { return };
    let (limits, largest) = (limits_of(&pseudo), largest_message(&pseudo));
    // The game checks its own size against this before sending itself.
    if !send(&mut socket, ready(limits.message_bytes)).await {
        return;
    }
    // The demonstration games held at once, each in memory: the place is given back when the connection ends.
    let _place = if pseudo == DEMO {
        match server.demo_games.clone().try_acquire_owned() {
            Ok(place) => Some(place),
            Err(_) => {
                send(&mut socket, refused("demo_full", "trop de parties de démonstration ouvertes : réessayez plus tard")).await;
                return;
            }
        }
    } else {
        None
    };
    let mut conversation = match Conversation::new() {
        Ok(conversation) => conversation,
        Err(error) => {
            eprintln!("{error}, the connection is closed");
            return;
        }
    };
    while let Some(message) = heard(&mut socket, &limits, largest).await {
        let reply = conversation.hear(&server.catalogs, &message);
        // A client that is gone ends the conversation, and so does one whose first game was refused.
        if !send(&mut socket, reply).await || !conversation.is_open() {
            return;
        }
    }
}

/// Makes the account `pseudo`, or changes its password: the password is the first line of the input.
fn account(pseudo: &str, database: &str) -> Result<(), String> {
    let mut password = String::new();
    std::io::stdin().read_line(&mut password).map_err(|error| format!("cannot read the password: {error}"))?;
    Store::open(database)?.set_account(pseudo, password.trim_end_matches(['\r', '\n']))?;
    println!("account {pseudo} is ready");
    Ok(())
}

#[tokio::main]
async fn main() -> Result<(), String> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    if let [command, pseudo, flag, database] = arguments.as_slice()
        && command == "account"
        && flag == "--db"
    {
        return account(pseudo, database);
    }
    let [catalogs, flag, database, rest @ ..] = arguments.as_slice() else { return Err(USAGE.to_owned()) };
    if flag != "--db" || rest.is_empty() || rest.len() % 2 != 0 || rest.chunks(2).any(|pair| pair[0] != "--origin") {
        return Err(USAGE.to_owned());
    }
    let origins = rest.chunks(2).map(|pair| pair[1].clone()).collect();
    let catalogs = read_catalogs(catalogs)?;
    make_folder_of(database)?;
    let saves: Saves = Arc::new(Mutex::new(Store::open(database)?));
    let server = Arc::new(Server { catalogs, saves: saves.clone(), origins, demo_games: Arc::new(Semaphore::new(DEMO_GAMES)) });
    let app = Router::new().route("/ws", get(socket)).with_state(server).merge(routes(saves));
    let listener = tokio::net::TcpListener::bind(ADDRESS).await.map_err(|error| format!("cannot listen on {ADDRESS}: {error}"))?;
    println!("listening on {ADDRESS}; saves are in {database}");
    axum::serve(listener, app).await.map_err(|error| error.to_string())
}
