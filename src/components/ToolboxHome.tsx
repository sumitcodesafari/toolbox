import React from 'react';
import {
  ArrowRight,
  Cpu,
  GitBranch,
  HardDrive,
  History,
  KeyRound,
  LayoutGrid,
  LucideIcon,
  PlusCircle,
  Settings,
  ShieldCheck,
} from 'lucide-react';

export type ToolboxToolId = 'home' | 'disklens' | 'vault' | 'git' | 'history' | 'settings';

interface ToolboxHomeProps {
  onSelectTool: (tool: ToolboxToolId) => void;
  driveCount: number;
}

interface ToolDefinition {
  id: Exclude<ToolboxToolId, 'home'>;
  name: string;
  tagline: string;
  description: string;
  badge: string;
  accent: string;
  icon: LucideIcon;
}

export const TOOLBOX_TOOLS: ToolDefinition[] = [
  {
    id: 'disklens',
    name: 'DiskLens',
    tagline: 'Storage Analyzer & Safe Cleanup',
    description:
      'Scan local drives, Google Drive, and cloud folders with treemaps, delete impact analysis, and safe cleanup.',
    badge: 'Storage Tool',
    accent: '#60a5fa',
    icon: HardDrive,
  },
  {
    id: 'vault',
    name: 'Password Vault',
    tagline: 'Credentials, Age & Health Monitor',
    description:
      'Organize Google, Instagram, GitHub, and GitLab logins, track password age/health, last-10 history, and browser extension sync.',
    badge: 'Security Tool',
    accent: '#34d399',
    icon: KeyRound,
  },
  {
    id: 'git',
    name: 'Git Accounts',
    tagline: 'Multi-Account SSH & Identity Switcher',
    description:
      'Save multiple GitHub, GitLab, and self-hosted accounts, toggle active SSH keys, test connections, and manage global commit identity.',
    badge: 'Developer Tool',
    accent: '#f472b6',
    icon: GitBranch,
  },
  {
    id: 'history',
    name: 'Delete History',
    tagline: 'Cleanup Audit Log',
    description:
      'Review past file deletions, space freed, and transaction logs across local drives and cloud storage.',
    badge: 'Audit Tool',
    accent: '#a78bfa',
    icon: History,
  },
  {
    id: 'settings',
    name: 'Settings & Environment',
    tagline: 'Preferences & Dependency Check',
    description:
      'Configure default deletion behavior and inspect installed runtimes, packages, and OS tools with live version checks.',
    badge: 'System Tool',
    accent: '#fbbf24',
    icon: Settings,
  },
];

export const ToolboxHome: React.FC<ToolboxHomeProps> = ({ onSelectTool, driveCount }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <LayoutGrid size={17} color="#60a5fa" />
          <strong style={{ fontSize: 14.5 }}>Toolbox</strong>
          <span style={{ fontSize: 12, color: '#64748b' }}>Personal Desktop Utility Suite</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#94a3b8' }}>
          <Cpu size={14} color="#60a5fa" />
          <span>{driveCount} Drive(s) Detected · Modular Workspace</span>
        </div>
      </header>

      <div className="main-scroll">
        <div
          className="panel"
          style={{
            padding: '20px 22px',
            marginBottom: 18,
            background:
              'linear-gradient(135deg, rgba(37, 99, 235, 0.14) 0%, rgba(15, 23, 42, 0.9) 65%)',
            border: '1px solid rgba(59, 130, 246, 0.3)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <ShieldCheck size={20} color="#60a5fa" />
            <h1 style={{ margin: 0, fontSize: 18, color: '#f8fafc' }}>Welcome to Toolbox</h1>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1', maxWidth: 680, lineHeight: 1.55 }}>
            All your desktop utilities in one place. Launch <strong>DiskLens</strong> for storage
            analysis &amp; cleanup, open <strong>Password Vault</strong> to organize accounts and
            monitor password health, or inspect system dependencies in <strong>Settings</strong>.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 14,
          }}
        >
          {TOOLBOX_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                className="panel"
                style={{
                  textAlign: 'left',
                  padding: '18px 18px 16px',
                  cursor: 'pointer',
                  border: '1px solid #1e293b',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 12,
                  transition: 'border-color 0.15s ease, transform 0.15s ease',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 10,
                    }}
                  >
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: `${tool.accent}1a`,
                        border: `1px solid ${tool.accent}44`,
                      }}
                    >
                      <Icon size={19} color={tool.accent} />
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: `${tool.accent}18`,
                        color: tool.accent,
                        border: `1px solid ${tool.accent}35`,
                      }}
                    >
                      {tool.badge}
                    </span>
                  </div>

                  <div style={{ fontSize: 15, fontWeight: 700, color: '#f1f5f9' }}>
                    {tool.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#93c5fd', marginTop: 2 }}>{tool.tagline}</div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 8, lineHeight: 1.5 }}>
                    {tool.description}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    color: tool.accent,
                  }}
                >
                  <span>Open {tool.name}</span>
                  <ArrowRight size={13} />
                </div>
              </button>
            );
          })}

          <div
            className="panel"
            style={{
              padding: '18px',
              border: '1px dashed #253047',
              background: 'rgba(11, 15, 23, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'flex-start',
              gap: 8,
            }}
          >
            <PlusCircle size={20} color="#64748b" />
            <div style={{ fontSize: 14, fontWeight: 600, color: '#94a3b8' }}>
              Extensible Tool Architecture
            </div>
            <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>
              More utilities can be plugged directly into the left Tool Rail and Toolbox launcher as
              new modules are added.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
