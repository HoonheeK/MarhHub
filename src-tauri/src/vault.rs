use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::Path;

fn derive_vault_key() -> [u8; 32] {
    let uid = machine_uid::get().unwrap_or_else(|_| "marhhub-fallback-machine-key".to_string());
    let mut hasher = Sha256::new();
    hasher.update(b"MarhHub-Vault-v1:");
    hasher.update(uid.as_bytes());
    let result = hasher.finalize();
    let mut key = [0u8; 32];
    key.copy_from_slice(&result);
    key
}

fn load_vault_map(vault_path: &Path) -> HashMap<String, String> {
    if !vault_path.exists() {
        return HashMap::new();
    }
    let Ok(raw) = std::fs::read_to_string(vault_path) else {
        return HashMap::new();
    };
    let Ok(bytes) = B64.decode(raw.trim()) else {
        return HashMap::new();
    };
    if bytes.len() < 13 {
        return HashMap::new();
    }
    let key = derive_vault_key();
    let cipher = Aes256Gcm::new_from_slice(&key).expect("32-byte key");
    let nonce = Nonce::from_slice(&bytes[..12]);
    let Ok(plain) = cipher.decrypt(nonce, &bytes[12..]) else {
        return HashMap::new();
    };
    serde_json::from_slice(&plain).unwrap_or_default()
}

fn save_vault_map(vault_path: &Path, map: &HashMap<String, String>) -> Result<(), String> {
    if let Some(parent) = vault_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json_bytes = serde_json::to_vec(map).map_err(|e| e.to_string())?;
    let key = derive_vault_key();
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|e| e.to_string())?;

    // Deterministic unique nonce per write based on current timestamp hash
    let mut nonce_hasher = Sha256::new();
    nonce_hasher.update(chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0).to_le_bytes());
    let digest = nonce_hasher.finalize();
    let nonce_bytes = &digest[..12];
    let nonce = Nonce::from_slice(nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, json_bytes.as_ref())
        .map_err(|e| format!("Vault encryption failed: {e}"))?;

    let mut combined = Vec::with_capacity(12 + ciphertext.len());
    combined.extend_from_slice(nonce_bytes);
    combined.extend_from_slice(&ciphertext);

    std::fs::write(vault_path, B64.encode(combined)).map_err(|e| e.to_string())
}

pub fn save_secret(vault_path: &Path, account_id: &str, secret: &str) -> Result<(), String> {
    let mut map = load_vault_map(vault_path);
    map.insert(account_id.to_string(), secret.to_string());
    save_vault_map(vault_path, &map)
}

pub fn get_secret(vault_path: &Path, account_id: &str) -> Option<String> {
    let map = load_vault_map(vault_path);
    map.get(account_id).cloned()
}

pub fn delete_secret(vault_path: &Path, account_id: &str) -> Result<(), String> {
    let mut map = load_vault_map(vault_path);
    map.remove(account_id);
    save_vault_map(vault_path, &map)
}
