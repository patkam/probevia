use keyring::{Entry, Error};
use tauri::async_runtime::spawn_blocking;

const SERVICE: &str = "Probevia Mockvia token";

async fn on_entry<Answer: Send + 'static>(
    server: String,
    run: impl FnOnce(Entry) -> keyring::Result<Answer> + Send + 'static,
) -> Result<Answer, String> {
    spawn_blocking(move || Entry::new(SERVICE, &server).and_then(run))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn read_mockvia_token(server: String) -> Result<Option<String>, String> {
    on_entry(server, |entry| match entry.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(Error::NoEntry) => Ok(None),
        Err(error) => Err(error),
    })
    .await
}

#[tauri::command]
pub async fn save_mockvia_token(server: String, token: String) -> Result<(), String> {
    on_entry(server, move |entry| entry.set_password(&token)).await
}

#[tauri::command]
pub async fn delete_mockvia_token(server: String) -> Result<(), String> {
    on_entry(server, |entry| match entry.delete_credential() {
        Err(Error::NoEntry) => Ok(()),
        result => result,
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::async_runtime::block_on;

    #[test]
    fn a_token_is_kept_until_it_is_deleted() {
        let server = || format!("http://test-{}.invalid", std::process::id());
        let read = || block_on(read_mockvia_token(server())).unwrap();
        assert_eq!(read(), None);
        block_on(save_mockvia_token(server(), "first-token".into())).unwrap();
        block_on(save_mockvia_token(server(), "second-token".into())).unwrap();
        assert_eq!(read().as_deref(), Some("second-token"));
        block_on(delete_mockvia_token(server())).unwrap();
        block_on(delete_mockvia_token(server())).unwrap();
        assert_eq!(read(), None);
    }
}
