//! The desktop application's program: its requests one after another on one input, a saved game kept, no limit, and a day asked too early refused.

use urbanicompta_server::local::serve;
use urbanicompta_server::store::Store;
use serde_json::{Value, json};

fn request(method: &str, path: &[&str], body: &str) -> Vec<u8> {
    let mut bytes = json!({ "method": method, "path": path, "length": body.len() }).to_string().into_bytes();
    bytes.push(b'\n');
    bytes.extend(body.as_bytes());
    bytes
}

/// What `serve` wrote: each answer's status and body.
fn answers(mut output: &[u8]) -> Vec<(u64, String)> {
    let mut read = Vec::new();
    while let Some(end) = output.iter().position(|byte| *byte == b'\n') {
        let header: Value = serde_json::from_slice(&output[..end]).expect("a header");
        let length = header["length"].as_u64().expect("a length") as usize;
        let body = &output[end + 1..end + 1 + length];
        read.push((header["status"].as_u64().expect("a status"), String::from_utf8(body.to_vec()).expect("text")));
        output = &output[end + 1 + length..];
    }
    read
}

#[test]
fn the_player_at_home_keeps_games_without_account_nor_limit() {
    let store = Store::open_local(":memory:").expect("a store");
    let ask = |requests: Vec<Vec<u8>>| {
        let mut output = Vec::new();
        serve(requests.concat().as_slice(), &mut output, &json!({}), &store).expect("served to the end of the input");
        answers(&output)
    };

    // Accents take several bytes: the length is in bytes on both sides.
    let game = json!({ "name": "Été à Urbanicompta", "turn": 3, "data": { "ville": "Orée" } }).to_string();
    let first = ask(vec![
        request("GET", &["session"], ""),
        request("GET", &["profiles"], ""),
        request("POST", &["saves"], &game),
        request("GET", &["saves"], ""),
        request("GET", &["nowhere"], ""),
        request("POST", &["game"], r#"{"version":1,"type":"advance"}"#),
        request("POST", &["game"], r#"{"version":1,"type":"resume"}"#),
    ]);
    let body = |at: usize| serde_json::from_str::<Value>(&first[at].1).expect("json");
    assert_eq!(first.iter().map(|(status, _)| *status).collect::<Vec<_>>(), [200, 200, 200, 200, 404, 200, 200]);
    assert_eq!(body(0)["limits"], json!({ "saves": null, "profiles": null, "saveBytes": null }));
    assert_eq!(body(1), json!({ "profiles": ["Alekso"] }));
    assert_eq!((body(3)["saves"][0]["name"].as_str(), body(3)["storage"]["total"].is_null()), (Some("Été à Urbanicompta"), true));
    assert_eq!(body(5)["type"], "refused");
    assert_eq!(body(6), json!({ "version": 1, "type": "ready", "limits": { "messageBytes": null } }));

    let id = body(2)["id"].as_str().expect("an id").to_owned();
    let second = ask(vec![request("GET", &["saves", &id], ""), request("DELETE", &["saves", &id], ""), request("GET", &["saves", &id], "")]);
    assert_eq!(serde_json::from_str::<Value>(&second[0].1).expect("json")["data"]["ville"], "Orée");
    assert_eq!((second[1].0, second[2].0), (200, 404));

    // No demonstration account at home, and no server account can be the local player's.
    assert_eq!(store.password_hash("demo").expect("read"), None);
    assert!(store.set_account("@local", "k7#Qv!2mZp9@Lr4$Xw8&Nd").is_err());
}
