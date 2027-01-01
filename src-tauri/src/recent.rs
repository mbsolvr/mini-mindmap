use crate::storage::atomic_write;
use std::{fs, path::Path, sync::Mutex};
use tauri::Manager;

const LIMIT: usize = 8;
const UNAVAILABLE: &str = "Could not access recent files";

#[derive(Default)]
pub(crate) struct RecentFiles(Mutex<Vec<String>>);

fn eligible(path: &str) -> bool {
    let path = Path::new(path);
    path.is_absolute()
        && path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("minimap"))
}

impl RecentFiles {
    pub(crate) fn load(dir: &Path) -> Self {
        let mut paths: Vec<String> = fs::read(dir.join("recent.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        paths.retain(|path| eligible(path));
        paths.truncate(LIMIT);
        Self(Mutex::new(paths))
    }

    fn update(
        &self,
        dir: &Path,
        path: Option<&str>,
        remember: bool,
    ) -> Result<Vec<String>, String> {
        let mut current = self.0.lock().map_err(|_| UNAVAILABLE)?;
        let mut paths = current.clone();
        if let Some(path) = path {
            paths.retain(|entry| entry != path);
            if remember && eligible(path) {
                paths.insert(0, path.into());
                paths.truncate(LIMIT);
            }
        } else {
            paths.clear();
        }
        if *current != paths {
            fs::create_dir_all(dir).map_err(|_| UNAVAILABLE)?;
            let bytes = serde_json::to_vec(&paths).map_err(|_| UNAVAILABLE)?;
            atomic_write(&dir.join("recent.json"), &bytes).map_err(|_| UNAVAILABLE)?;
            *current = paths.clone();
        }
        Ok(paths)
    }

    pub(crate) fn check(&self, path: &str) -> Result<(), String> {
        if self
            .0
            .lock()
            .map_err(|_| UNAVAILABLE)?
            .iter()
            .any(|p| p == path)
        {
            Ok(())
        } else {
            Err("Choose the file again using Open".into())
        }
    }
}

pub(crate) fn remember(app: &tauri::AppHandle, path: &str) {
    // A history write failure must never turn a successful file operation into a failed save.
    if let Ok(dir) = app.path().app_local_data_dir() {
        let _ = app.state::<RecentFiles>().update(&dir, Some(path), true);
    }
}

#[tauri::command]
pub(crate) fn recent_files(recent: tauri::State<'_, RecentFiles>) -> Result<Vec<String>, String> {
    recent
        .0
        .lock()
        .map(|paths| paths.clone())
        .map_err(|_| UNAVAILABLE.into())
}

#[tauri::command]
pub(crate) async fn forget_recent(
    app: tauri::AppHandle,
    path: Option<String>,
) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = app.path().app_local_data_dir().map_err(|_| UNAVAILABLE)?;
        app.state::<RecentFiles>()
            .update(&dir, path.as_deref(), false)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::temp_dir;

    #[test]
    fn only_remembered_files_can_be_reopened_and_forgetting_preserves_files() {
        let dir = temp_dir();
        let recent = RecentFiles::load(&dir);
        let path = |i| {
            dir.join(format!("导图 {i}.minimap"))
                .to_string_lossy()
                .into_owned()
        };
        for i in 0..=LIMIT {
            recent.update(&dir, Some(&path(i)), true).unwrap();
        }
        let list = recent.update(&dir, Some(&path(1)), true).unwrap();
        assert_eq!(list.len(), LIMIT);
        assert_eq!(list[0], path(1));
        let loaded = RecentFiles::load(&dir);
        assert!(loaded.check(&path(0)).is_err());
        assert!(loaded.check(&path(1)).is_ok());
        assert!(loaded.check(&path(99)).is_err());
        fs::write(path(1), b"keep").unwrap();
        loaded.update(&dir, Some(&path(1)), false).unwrap();
        assert!(loaded.check(&path(1)).is_err());
        loaded.update(&dir, None, false).unwrap();
        assert!(RecentFiles::load(&dir).check(&path(2)).is_err());
        assert_eq!(fs::read(path(1)).unwrap(), b"keep");
        fs::remove_dir_all(dir).unwrap();
    }
}
