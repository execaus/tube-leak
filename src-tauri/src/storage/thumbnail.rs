//! Небольшие локальные копии обложек для истории. Сбой обложки не влияет на файл видео.

use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
#[cfg(not(test))]
use std::sync::atomic::{AtomicU64, Ordering};
#[cfg(not(test))]
use std::time::Duration;

use base64::Engine as _;

const MAX_BYTES: usize = 256 * 1024;
#[cfg(not(test))]
const FETCH_TIMEOUT: Duration = Duration::from_secs(8);
#[cfg(not(test))]
static TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);

fn valid_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

pub fn thumbnail_url(id: &str) -> Option<String> {
    valid_id(id).then(|| format!("https://i.ytimg.com/vi/{id}/mqdefault.jpg"))
}

fn path(dir: &Path, id: &str) -> Option<PathBuf> {
    valid_id(id).then(|| dir.join(format!("{id}.jpg")))
}

fn is_jpeg(bytes: &[u8]) -> bool {
    bytes.len() >= 4 && bytes.starts_with(&[0xff, 0xd8, 0xff]) && bytes.len() <= MAX_BYTES
}

/// Читает только принадлежащий приложению маленький JPEG. Повреждение кэша даёт заглушку.
pub fn data_url(dir: &Path, id: &str) -> Option<String> {
    let path = path(dir, id)?;
    let file = fs::File::open(path).ok()?;
    let mut bytes = Vec::new();
    file.take((MAX_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .ok()?;
    is_jpeg(&bytes).then(|| {
        format!(
            "data:image/jpeg;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes)
        )
    })
}

/// Сеть только к фиксированному CDN и id из строгого белого списка.
/// Ошибка вызывающему нужна лишь для журнала: загрузка видео уже завершилась.
#[cfg(not(test))]
pub fn fetch_into(dir: &Path, id: &str) -> Result<(), String> {
    let url = thumbnail_url(id).ok_or("некорректный id ролика")?;
    let target = path(dir, id).ok_or("некорректный путь превью")?;
    if data_url(dir, id).is_some() {
        return Ok(());
    }
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(FETCH_TIMEOUT))
        .https_only(true)
        .max_redirects(0)
        .build();
    let agent = ureq::Agent::new_with_config(config);
    let mut response = agent.get(&url).call().map_err(|err| err.to_string())?;
    let mut bytes = Vec::new();
    response
        .body_mut()
        .as_reader()
        .take((MAX_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|err| err.to_string())?;
    if !is_jpeg(&bytes) {
        return Err("сервер вернул не JPEG или слишком большой файл".to_owned());
    }
    fs::create_dir_all(dir).map_err(|err| err.to_string())?;
    let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temporary = dir.join(format!("{id}.{}.{}.tmp", std::process::id(), sequence));
    fs::write(&temporary, bytes).map_err(|err| err.to_string())?;
    match fs::rename(&temporary, &target) {
        Ok(()) => Ok(()),
        Err(_err) if target.exists() => {
            let _ = fs::remove_file(&temporary);
            Ok(())
        }
        Err(err) => {
            let _ = fs::remove_file(&temporary);
            Err(err.to_string())
        }
    }
}

pub fn remove(dir: &Path, id: &str) -> io::Result<()> {
    let Some(path) = path(dir, id) else {
        return Ok(());
    };
    match fs::remove_file(path) {
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_a_path_instead_of_a_video_id() {
        let dir = tempfile::tempdir().unwrap();
        assert!(thumbnail_url("../outside11").is_none());
        assert!(data_url(dir.path(), "../outside11").is_none());
        assert!(remove(dir.path(), "../outside11").is_ok());
    }

    #[test]
    fn reads_a_cached_cover_without_network() {
        let dir = tempfile::tempdir().unwrap();
        let bytes = [0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02];
        fs::write(dir.path().join("abcdefghijk.jpg"), bytes).unwrap();
        assert_eq!(
            data_url(dir.path(), "abcdefghijk").as_deref(),
            Some("data:image/jpeg;base64,/9j/4AEC")
        );
    }
}
