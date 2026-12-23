use std::sync::Mutex as StdMutex;
use std::sync::mpsc::{Receiver, channel};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::async_runtime::{Mutex, spawn};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};

const STOP_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Clone, Serialize)]
pub struct Connection {
    port: u16,
    token: String,
}

#[derive(Deserialize)]
struct Announcement {
    port: u16,
}

struct Process {
    child: CommandChild,
    ended: Receiver<()>,
}

#[derive(Default)]
pub struct Engine {
    connection: Mutex<Option<Connection>>,
    process: StdMutex<Option<Process>>,
}

impl Engine {
    fn is_running(&self) -> bool {
        let process = self.process.lock().unwrap();
        process.as_ref().is_some_and(|process| {
            matches!(
                process.ended.try_recv(),
                Err(std::sync::mpsc::TryRecvError::Empty)
            )
        })
    }

    pub fn stop(&self) {
        let Some(mut process) = self.process.lock().unwrap().take() else {
            return;
        };
        let asked = process.child.write(b"stop\n").is_ok();
        if !asked || process.ended.recv_timeout(STOP_TIMEOUT).is_err() {
            let _ = process.child.kill();
        }
    }
}

fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| error.to_string())?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

#[tauri::command]
pub async fn engine_connection(
    app: AppHandle,
    engine: State<'_, Engine>,
) -> Result<Connection, String> {
    let mut connection = engine.connection.lock().await;
    if let Some(current) = connection.as_ref()
        && engine.is_running()
    {
        return Ok(current.clone());
    }
    *connection = None;
    let started = start(&app, &engine).await?;
    *connection = Some(started.clone());
    Ok(started)
}

async fn start(app: &AppHandle, engine: &Engine) -> Result<Connection, String> {
    let resources = app
        .path()
        .resource_dir()
        .map_err(|error| error.to_string())?;
    let script = dunce::simplified(&resources).join("engine/dist/main.mjs");
    let token = random_token()?;
    let (mut events, child) = app
        .shell()
        .sidecar("probevia-node")
        .map_err(|error| error.to_string())?
        .arg(script)
        .env("PROBEVIA_ENGINE_TOKEN", &token)
        .spawn()
        .map_err(|error| error.to_string())?;
    let (announce_end, ended) = channel();
    *engine.process.lock().unwrap() = Some(Process { child, ended });
    let port = loop {
        match events.recv().await {
            Some(CommandEvent::Stdout(line)) => {
                let announced = serde_json::from_slice::<Announcement>(&line);
                break announced.map_err(|error| error.to_string())?.port;
            }
            Some(CommandEvent::Stderr(line)) => report(&line),
            Some(CommandEvent::Terminated(_)) | None => {
                return Err("the engine ended before it was ready".into());
            }
            Some(_) => {}
        }
    };
    spawn(async move {
        while let Some(event) = events.recv().await {
            if let CommandEvent::Stderr(line) = event {
                report(&line);
            }
        }
        let _ = announce_end.send(());
    });
    Ok(Connection { port, token })
}

fn report(line: &[u8]) {
    eprint!("{}", String::from_utf8_lossy(line));
}
