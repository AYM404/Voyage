use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;
use std::path::Path;

// Reuse the existing SQLite file, including its journal and revision checks.
pub fn history_path(folder: &Path) -> std::io::Result<std::path::PathBuf> {
    let current = folder.join("voyage.sqlite");
    if !current.try_exists()?
        && let Some(parent) = folder.parent()
    {
        let prior = parent.join("org.framebridge.desktop/framebridge.sqlite");
        if prior.try_exists()? {
            return Ok(prior);
        }
    }
    Ok(current)
}

pub fn store(path: &Path, data: Option<Value>) -> Result<Value, String> {
    let mut conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.busy_timeout(std::time::Duration::from_secs(3))
        .map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let version: i64 = tx
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    match version {
        0 => tx
            .execute_batch(
                "CREATE TABLE workspace(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL);
             PRAGMA user_version=1;",
            )
            .map_err(|e| e.to_string())?,
        1 => (),
        _ => return Err("This history requires a newer version of Voyage.".into()),
    }
    let result = if let Some(value) = data {
        let runs = value["runs"].as_array().ok_or("Missing run list")?;
        if !value["preferences"].is_object()
            || !value["comparisons"].is_array()
            || runs.iter().any(|r| r["demo"] != false)
        {
            return Err("Only imports and preferences can be saved here.".into());
        }
        let revision:i64 = tx.query_row(
            "SELECT COALESCE((SELECT json_extract(data,'$.revision') FROM workspace WHERE id=1),0)",
            [], |row|row.get(0)
        ).map_err(|e|e.to_string())?;
        if revision.checked_add(1) != value["revision"].as_i64() {
            return Err("History changed in another window. Reopen Voyage before saving.".into());
        }
        let body = value.to_string();
        if body.len() > 32 * 1024 * 1024 {
            return Err("Local history is full. Export and remove older runs first.".into());
        }
        tx.execute(
            "INSERT OR REPLACE INTO workspace(id,data) VALUES(1,?1)",
            [body],
        )
        .map_err(|e| e.to_string())?;
        Value::Null
    } else {
        let raw: Option<String> = tx
            .query_row("SELECT data FROM workspace WHERE id=1", [], |row| {
                row.get(0)
            })
            .optional()
            .map_err(|e| e.to_string())?;
        serde_json::from_str(raw.as_deref().unwrap_or("null")).map_err(|e| e.to_string())?
    };
    tx.commit().map_err(|e| e.to_string())?;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn rename_preserves_existing_history_and_prefers_a_current_workspace() {
        let root = tempfile::tempdir().unwrap();
        let folder = root.path().join("org.voyage.desktop");
        let path = folder.join("voyage.sqlite");
        assert_eq!(history_path(&folder).unwrap(), path);
        let prior = root
            .path()
            .join("org.framebridge.desktop/framebridge.sqlite");
        std::fs::create_dir_all(prior.parent().unwrap()).unwrap();
        let data = json!({"revision":1,"preferences":{},"runs":[],"comparisons":[]});
        store(&prior, Some(data.clone())).unwrap();
        assert_eq!(store(&history_path(&folder).unwrap(), None).unwrap(), data);
        std::fs::create_dir_all(&folder).unwrap();
        store(&path, None).unwrap();
        assert_eq!(history_path(&folder).unwrap(), path);
    }

    #[test]
    fn stale_window_cannot_overwrite_a_newer_save() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("history.sqlite");
        let one = json!({"revision":1,"preferences":{},"runs":[],"comparisons":[]});
        store(&path, Some(one.clone())).unwrap();
        let mut two = one.clone();
        two["revision"] = json!(2);
        store(&path, Some(two.clone())).unwrap();
        assert!(store(&path, Some(one)).is_err());
        assert_eq!(store(&path, None).unwrap(), two);
    }

    #[test]
    fn survives_reopen_and_rejects_demo_without_losing_data() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("history.sqlite");
        let data = json!({"revision":1,"preferences":{"target":40},"runs":[{"id":"one","demo":false}],"comparisons":[]});
        store(&path, Some(data.clone())).unwrap();
        let mut demo = data.clone();
        demo["revision"] = json!(2);
        demo["runs"][0]["demo"] = json!(true);
        assert!(store(&path, Some(demo)).is_err());
        assert_eq!(store(&path, None).unwrap(), data);
    }
}
