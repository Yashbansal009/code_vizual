import { useState } from 'react';
import { FileCode2, Download, Copy, Check, X, FolderArchive } from 'lucide-react';
import { downloadZip as triggerZipDownload } from '@/lib/zip';

interface CodePanelProps {
  main: string;
  variables: string;
  outputs: string;
  providers?: string;
  versions?: string;
  allFiles?: Record<string, string>;
  projectName?: string;
  onClose: () => void;
}

type Tab = 'main' | 'variables' | 'outputs' | 'providers' | 'versions';

export function CodePanel({
  main,
  variables,
  outputs,
  providers = '',
  versions = '',
  allFiles,
  projectName = 'terraform',
  onClose,
}: CodePanelProps) {
  const [tab, setTab] = useState<Tab>('main');
  const [copied, setCopied] = useState(false);

  const getTabContent = (t: Tab) => {
    switch (t) {
      case 'main':
        return main;
      case 'variables':
        return variables;
      case 'outputs':
        return outputs;
      case 'providers':
        return providers || 'provider "aws" {\n  region = var.aws_region\n}\n';
      case 'versions':
        return versions || 'terraform {\n  required_version = ">= 1.5.0"\n}\n';
    }
  };

  const content = getTabContent(tab);

  const copy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadZip = () => {
    const files: Record<string, string> = allFiles && Object.keys(allFiles).length > 0
      ? { ...allFiles }
      : {
          'main.tf': main,
          'variables.tf': variables,
          'outputs.tf': outputs,
          'providers.tf': providers || 'provider "aws" {\n  region = var.aws_region\n}\n',
          'versions.tf': versions || 'terraform {\n  required_version = ">= 1.5.0"\n}\n',
          'terraform.tfvars.example': '# Example variables\naws_region = "us-east-1"\n',
          'README.md': '# Terraform Configuration\n\nRun:\n```bash\nterraform init\nterraform plan\nterraform apply\n```\n',
        };

    const safeName = (projectName || 'architecture')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'terraform';

    triggerZipDownload(files, `${safeName}-terraform.zip`);
  };

  return (
    <div className="w-full h-full bg-slate-900 border-l border-slate-800 flex flex-col">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-3">
        <FileCode2 className="w-4 h-4 text-sky-400" />
        <h2 className="text-sm font-semibold text-slate-200">Terraform Configuration</h2>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={copy}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            onClick={handleDownloadZip}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-sky-500/20 hover:bg-sky-500/30 text-xs text-sky-300 transition-colors border border-sky-500/30 font-medium"
            title="Download all Terraform files in a ZIP archive"
          >
            <Download className="w-3.5 h-3.5" />
            Download ZIP
          </button>
          <button onClick={onClose} className="w-7 h-7 rounded-md text-slate-500 hover:text-slate-300 hover:bg-slate-800 flex items-center justify-center transition-colors" title="Close code view">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 px-3 py-2 border-b border-slate-800 overflow-x-auto">
        {(['main', 'variables', 'outputs', 'providers', 'versions'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 rounded-md text-xs font-mono transition-colors whitespace-nowrap ${
              tab === t
                ? 'bg-slate-800 text-sky-300 shadow-sm border border-slate-700'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {t}.tf
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto bg-slate-950">
        <pre className="p-4 text-xs leading-relaxed text-slate-300 font-mono whitespace-pre">
          {content || '# No resources yet — add resources to generate Terraform'}
        </pre>
      </div>
    </div>
  );
}
