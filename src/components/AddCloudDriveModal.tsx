import React, { useState } from 'react';
import { Cloud, FolderOpen, X } from 'lucide-react';
import { CloudProvider } from '../types';

interface AddCloudDriveModalProps {
  onClose: () => void;
  onAdd: (input: { provider: CloudProvider; label: string; path: string }) => Promise<void>;
}

const PROVIDERS: { id: CloudProvider; name: string; hint: string }[] = [
  { id: 'google_drive', name: 'Google Drive', hint: 'e.g. G:\\My Drive or C:\\Users\\...\\Google Drive' },
  { id: 'onedrive', name: 'Microsoft OneDrive', hint: 'e.g. C:\\Users\\...\\OneDrive' },
  { id: 'dropbox', name: 'Dropbox', hint: 'e.g. C:\\Users\\...\\Dropbox' },
  { id: 'icloud', name: 'iCloud Drive', hint: 'e.g. C:\\Users\\...\\iCloudDrive' },
  { id: 'box', name: 'Box Drive', hint: 'e.g. C:\\Users\\...\\Box' },
  { id: 'custom', name: 'Other Cloud / Sync Drive', hint: 'Any local cloud sync folder or mounted drive' },
];

export const AddCloudDriveModal: React.FC<AddCloudDriveModalProps> = ({ onClose, onAdd }) => {
  const [provider, setProvider] = useState<CloudProvider>('google_drive');
  const [label, setLabel] = useState('Google Drive');
  const [folderPath, setFolderPath] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedMeta = PROVIDERS.find((p) => p.id === provider)!;

  const handleBrowse = async () => {
    const picked = await window.diskLens.pickFolder();
    if (picked) setFolderPath(picked);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderPath.trim()) return;
    setSaving(true);
    try {
      await onAdd({ provider, label: label.trim() || selectedMeta.name, path: folderPath.trim() });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Cloud size={18} color="#60a5fa" />
            <h2 style={{ margin: 0, fontSize: 16 }}>Add Cloud Drive</h2>
          </div>
          <button type="button" className="btn-secondary" style={{ padding: '5px 7px' }} onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>Cloud Provider</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`quick-btn ${provider === p.id ? 'active' : ''}`}
                  style={{ border: '1px solid #253047' }}
                  onClick={() => {
                    setProvider(p.id);
                    setLabel(p.name);
                  }}
                >
                  <Cloud size={13} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#94a3b8' }}>Display Name</label>
            <input
              type="text"
              className="modal-input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={selectedMeta.name}
            />
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#94a3b8' }}>Local Sync Folder or Drive Letter</label>
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <input
                type="text"
                className="modal-input mono"
                style={{ marginTop: 0 }}
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
                placeholder={selectedMeta.hint}
              />
              <button type="button" className="btn-secondary" onClick={handleBrowse}>
                <FolderOpen size={14} />
                Browse
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving || !folderPath.trim()}>
              {saving ? 'Adding...' : 'Add Cloud Drive'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
