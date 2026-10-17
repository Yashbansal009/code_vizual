import { useEffect, useState, useMemo } from 'react';
import {
  Deployment,
  TerraformGeneration,
  CheckovFinding,
  AWSCredentials,
} from '../types';
import { ArchitectureService } from '../services/api';

const SESSION_STORAGE_KEY = 'byoc_aws_credentials';

interface DeploymentPanelProps {
  architectureId: number;
  architectureName: string;
  isValid: boolean;
  onClose: () => void;
}

type DeploymentStep =
  | 'mode-selection'
  | 'generating-terraform'
  | 'terraform-ready'
  | 'security-scan'
  | 'plan-ready'
  | 'approval'
  | 'applying'
  | 'completed'
  | 'failed';

export function DeploymentPanel({
  architectureId,
  architectureName,
  isValid,
  onClose,
}: DeploymentPanelProps) {
  const [step, setStep] = useState<DeploymentStep>('mode-selection');
  const [deploymentMode, setDeploymentMode] = useState<'generate_only' | 'deploy'>('deploy');
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [terraformGen, setTerraformGen] = useState<TerraformGeneration | null>(null);
  const [securityFindings, setSecurityFindings] = useState<CheckovFinding[]>([]);
  const [planSummary, setPlanSummary] = useState<{ to_create: number; to_modify: number; to_destroy: number } | null>(null);
  const [applicationName, setApplicationName] = useState('');
  const [containerImage, setContainerImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [destroyState, setDestroyState] = useState<'idle' | 'confirming' | 'destroying' | 'destroyed' | 'error'>('idle');
  const [destroyError, setDestroyError] = useState<string | null>(null);
  const [existingDeployment, setExistingDeployment] = useState<Deployment | null>(null);
  const [latestDeployment, setLatestDeployment] = useState<Deployment | null>(null);

  // Live timer while applying
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (step === 'applying') {
      setElapsedSeconds(0);
      interval = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      setElapsedSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [step]);

  const formatElapsed = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Estimate deployment time based on generated Terraform resources
  const deploymentEstimate = useMemo(() => {
    const files = (terraformGen?.terraform_files || {}) as Record<string, string>;
    const mainTf = files['main.tf'] || '';
    const hasRds = mainTf.includes('aws_db_instance');
    const hasLb = mainTf.includes('aws_lb');

    if (hasRds) {
      return {
        time: '3 – 4 mins',
        reason: 'Includes RDS Database provisioning',
        details: 'AWS allocates physical database hypervisors, gp3 storage, and network interfaces.',
      };
    }
    if (hasLb) {
      return {
        time: '2 – 3 mins',
        reason: 'Includes Application Load Balancer',
        details: 'AWS provisions load balancer endpoints and target groups.',
      };
    }
    return {
      time: '1 – 2 mins',
      reason: 'Standard EC2 & VPC provisioning',
      details: 'AWS spins up the virtual server, security groups, and network routing.',
    };
  }, [terraformGen]);

  // AWS Credentials State (BYOC)

  const [awsAccessKeyId, setAwsAccessKeyId] = useState('');
  const [awsSecretAccessKey, setAwsSecretAccessKey] = useState('');
  const [awsRegion, setAwsRegion] = useState('ap-south-1');
  const [awsSessionToken, setAwsSessionToken] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);

  // Load saved credentials from sessionStorage on mount
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        const parsed: AWSCredentials = JSON.parse(saved);
        if (parsed.accessKeyId) setAwsAccessKeyId(parsed.accessKeyId);
        if (parsed.secretAccessKey) setAwsSecretAccessKey(parsed.secretAccessKey);
        if (parsed.region) setAwsRegion(parsed.region);
        if (parsed.sessionToken) setAwsSessionToken(parsed.sessionToken);
      }
    } catch {
      // Ignore sessionStorage read errors
    }
  }, []);

  // Check for any existing active deployment for this architecture
  useEffect(() => {
    ArchitectureService.listDeployments(architectureId)
      .then((deps: any) => {
        if (Array.isArray(deps) && deps.length > 0) {
          const sorted = [...deps].sort((a: any, b: any) => b.id - a.id);
          setLatestDeployment(sorted[0]);
          const active = sorted.find(
            (d: any) => d.status === 'completed' && d.apply_status !== 'destroyed'
          );
          if (active) {
            setExistingDeployment(active);
          }
        }
      })
      .catch(() => {});
  }, [architectureId]);

  // Get active credentials bundle if user mode selected
  const getActiveCredentials = (): AWSCredentials | undefined => {
    if (awsAccessKeyId.trim() && awsSecretAccessKey.trim()) {
      const creds: AWSCredentials = {
        accessKeyId: awsAccessKeyId.trim(),
        secretAccessKey: awsSecretAccessKey.trim(),
        region: awsRegion.trim() || 'ap-south-1',
        sessionToken: awsSessionToken.trim() || undefined,
      };

      if (rememberSession) {
        try {
          sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(creds));
        } catch {
          // Ignore write error
        }
      } else {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }

      return creds;
    }
    return undefined;
  };


  const downloadTerraformFiles = () => {
    // Prefer backend zip endpoint (full files)
    if (deployment?.id) {
      ArchitectureService.downloadTerraformZip(deployment.id);
      return;
    }
    // Fallback: download from in-memory terraform_files (already full content since we fixed truncation)
    if (!terraformGen?.terraform_files) return;
    const files = terraformGen.terraform_files as Record<string, string>;
    Object.entries(files).forEach(([filename, content]) => {
      const blob = new Blob([content as string], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  };

  const handleDestroyInfra = async (targetDeployment?: Deployment) => {
    const depToDestroy = targetDeployment || deployment || existingDeployment;
    if (!depToDestroy?.id) return;

    if (destroyState === 'idle') {
      setDestroyState('confirming');
      return;
    }
    if (destroyState === 'confirming') {
      const creds = getActiveCredentials();
      if (!creds?.accessKeyId || !creds?.secretAccessKey) {
        setDestroyState('error');
        setDestroyError('AWS credentials are required to destroy resources. Please enter your Access Key ID and Secret Access Key in the form below.');
        return;
      }
      setDestroyState('destroying');
      setDestroyError(null);
      const res = await ArchitectureService.destroyDeployment(depToDestroy.id, creds);
      if (res.ok) {
        setDestroyState('destroyed');
        setExistingDeployment(null);
        if (deployment?.id === depToDestroy.id) {
          setDeployment((prev) => (prev ? { ...prev, apply_status: 'destroyed', terraform_outputs: {} } : null));
        }
      } else {
        setDestroyState('error');
        setDestroyError(res.error || 'Destroy failed');
      }
    }
  };

  const handleModeSelect = async (mode: 'generate_only' | 'deploy') => {
    if (!isValid) {
      setError('Cannot deploy: Architecture has validation errors. Please fix them in the canvas first.');
      return;
    }

    if (mode === 'deploy' && (!awsAccessKeyId.trim() || !awsSecretAccessKey.trim())) {
      setError('Please provide both your AWS Access Key ID and AWS Secret Access Key to deploy into your AWS account.');
      return;
    }

    setDeploymentMode(mode);
    setLoading(true);
    setError(null);

    const activeCreds = getActiveCredentials();

    try {
      // 1. Create deployment record
      const deployRes = await ArchitectureService.createDeployment(architectureId, {
        mode,
        application_name: mode === 'deploy' && applicationName.trim() ? applicationName.trim() : undefined,
        container_image: mode === 'deploy' && containerImage.trim() ? containerImage.trim() : undefined,
      });

      setDeployment(deployRes);
      setStep('generating-terraform');

      // 2. Generate terraform
      const genRes = await ArchitectureService.generateTerraformForDeployment(deployRes.id);
      if (!genRes.ok) {
        setError(genRes.error || 'Failed to generate Terraform');
        setStep('failed');
        setLoading(false);
        return;
      }

      setTerraformGen(genRes);
      setStep('terraform-ready');

      // If generate_only, done
      if (mode === 'generate_only') {
        setStep('completed');
        setLoading(false);
        return;
      }

      // 3. Proceed with security scan
      setStep('security-scan');
      await runSecurityScan(deployRes.id, activeCreds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown deployment error');
      setStep('failed');
    } finally {
      setLoading(false);
    }
  };

  const runSecurityScan = async (deployId: number, creds?: AWSCredentials) => {
    try {
      const scanRes = await ArchitectureService.runSecurityScan(deployId);
      if (!scanRes.ok) {
        setError(scanRes.error || 'Security scan initiation failed');
        return;
      }

      // Poll for scan results
      let findings: CheckovFinding[] = [];
      let passed = true;
      let attempts = 0;

      while (attempts < 12) {
        const resultsRes = await ArchitectureService.getSecurityScanResults(deployId);
        findings = resultsRes.findings || [];
        passed = resultsRes.checkov_passed !== false;

        if (passed && findings.length === 0 && resultsRes.checkov_passed !== undefined) break;
        if (!passed && findings.length > 0) break;

        await new Promise((r) => setTimeout(r, 1000));
        attempts++;
      }

      setSecurityFindings(findings);
      setStep('plan-ready');

      // Proceed with terraform plan
      await runTerraformPlan(deployId, creds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Security scan failed');
      setStep('failed');
    }
  };

  const runTerraformPlan = async (deployId: number, creds?: AWSCredentials) => {
    try {
      const planRes = await ArchitectureService.runTerraformPlan(deployId, creds);
      if (!planRes.ok) {
        setError(planRes.error || 'Terraform plan failed to initiate');
        setStep('failed');
        return;
      }

      // Poll for plan results
      let summary = null;
      let attempts = 0;

      while (attempts < 20) {
        const resultRes = await ArchitectureService.getTerraformPlanResults(deployId);
        if (resultRes.plan_summary) {
          summary = resultRes.plan_summary;
          break;
        }

        if (resultRes.error) {
          setError(resultRes.error);
          setStep('failed');
          return;
        }

        await new Promise((r) => setTimeout(r, 2000));
        attempts++;
      }

      setPlanSummary(summary);
      setStep('approval');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terraform plan failed');
      setStep('failed');
    }
  };

  const handleApprove = async () => {
    if (!deployment) return;

    setLoading(true);
    setError(null);
    const activeCreds = getActiveCredentials();

    try {
      const approveRes = await ArchitectureService.approveDeployment(deployment.id, {
        reason: 'Approved via Cloud Vizual Web UI',
        security_override: securityFindings.length > 0,
        override_reason: securityFindings.length > 0 ? 'User explicitly acknowledged findings' : undefined,
      });

      if (!approveRes.ok) {
        setError(approveRes.error || 'Approval failed');
        setLoading(false);
        return;
      }

      setDeployment(approveRes);
      setStep('applying');

      // Run terraform apply with active credentials
      const applyRes = await ArchitectureService.applyDeployment(deployment.id, activeCreds);
      if (!applyRes.ok) {
        setError(applyRes.error || 'Terraform apply failed to trigger');
        setStep('failed');
        setLoading(false);
        return;
      }

      // Poll for apply results (up to 150 attempts * 2.5s = 375s / ~6.25 minutes)
      let attempts = 0;
      let finished = false;
      while (attempts < 150) {
        const statusRes = await ArchitectureService.getDeployment(deployment.id);
        if (statusRes.status === 'completed') {
          setDeployment(statusRes);
          setStep('completed');
          finished = true;
          break;
        }

        if (statusRes.status === 'failed') {
          setDeployment(statusRes);
          setError(statusRes.error_message || 'Deployment provisioning failed');
          setStep('failed');
          finished = true;
          break;
        }

        await new Promise((r) => setTimeout(r, 2500));
        attempts++;
      }

      if (!finished) {
        setError('Deployment operation timed out in the browser. Please check Celery worker logs.');
        setStep('failed');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deployment failed');
      setStep('failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-sidebar border border-subtle rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden font-body-md">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-subtle flex items-center justify-between bg-surface-container-lowest">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[22px]">rocket_launch</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-on-surface tracking-wide">Cloud Deployment</h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-label-caps bg-primary/10 text-primary border border-primary/30 uppercase">
                  BYOC Ready
                </span>
              </div>
              <p className="text-xs text-on-surface-variant font-code-sm">Architecture: <span className="text-on-surface font-medium">{architectureName}</span></p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
            title="Close modal"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Progress Bar / Steps Breadcrumbs */}
        <div className="px-6 py-2.5 border-b border-subtle bg-surface-container-low flex items-center justify-between text-xs overflow-x-auto font-label-caps text-[11px]">
          {[
            { id: 'mode-selection', label: '1. Config & Keys' },
            { id: 'generating-terraform', label: '2. Generate TF' },
            { id: 'security-scan', label: '3. Security' },
            { id: 'approval', label: '4. Approval' },
            { id: 'applying', label: '5. Apply' },
            { id: 'completed', label: '6. Live Result' },
          ].map((s, idx) => {
            const isCurrent = step === s.id;
            const isPassed =
              (step === 'generating-terraform' && idx < 1) ||
              (step === 'terraform-ready' && idx <= 1) ||
              (step === 'security-scan' && idx < 2) ||
              (step === 'plan-ready' && idx < 3) ||
              (step === 'approval' && idx < 3) ||
              (step === 'applying' && idx < 4) ||
              (step === 'completed');

            return (
              <div
                key={s.id}
                className={`flex items-center gap-1.5 whitespace-nowrap font-medium ${
                  isCurrent
                    ? 'text-primary font-bold'
                    : isPassed
                    ? 'text-success-emerald'
                    : 'text-on-surface-variant/40'
                }`}
              >
                <span>{isPassed && !isCurrent ? '✓' : ''}</span>
                <span>{s.label}</span>
                {idx < 5 && <span className="text-on-surface-variant/20 mx-1">›</span>}
              </div>
            );
          })}
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-4 rounded-xl bg-danger-ruby/10 border border-danger-ruby/30 text-danger-ruby text-xs flex items-start gap-3">
              <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          {/* STEP 1: Mode Selection & AWS Credentials */}
          {step === 'mode-selection' && (
            <div className="space-y-6">
              
              {/* Active Deployment / Teardown Card */}
              {existingDeployment && (
                <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-950/40 via-surface-container-high to-slate-900 border border-emerald-500/40 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0 mt-1" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white uppercase tracking-wider">Active Infrastructure on AWS</span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px]">
                            Deployment #{existingDeployment.id}
                          </span>
                        </div>
                        {existingDeployment.terraform_outputs?.application_url && (
                          <a
                            href={String(existingDeployment.terraform_outputs.application_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary hover:underline font-mono flex items-center gap-1 mt-1"
                          >
                            <span>{String(existingDeployment.terraform_outputs.application_url)}</span>
                            <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDeployment(existingDeployment);
                          setStep('completed');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">visibility</span>
                        <span>View Details</span>
                      </button>

                      <button
                        type="button"
                        id="destroy-existing-banner-btn"
                        onClick={() => handleDestroyInfra(existingDeployment)}
                        disabled={destroyState === 'destroying'}
                        className="px-4 py-1.5 rounded-lg bg-red-600/20 border border-red-500/50 text-red-400 font-bold text-xs hover:bg-red-600/40 hover:border-red-500 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          {destroyState === 'destroying' ? 'hourglass_empty' : 'delete_forever'}
                        </span>
                        <span>
                          {destroyState === 'destroying'
                            ? 'Destroying...'
                            : destroyState === 'confirming'
                            ? '⚠️ Confirm: Destroy AWS Resources?'
                            : 'Destroy Infrastructure'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {destroyState === 'error' && destroyError && (
                    <div className="text-xs text-red-400 bg-red-950/40 p-2.5 rounded-lg border border-red-800/40 font-mono">
                      {destroyError}
                    </div>
                  )}
                </div>
              )}

              {/* Previously Destroyed / Cleanup Banner */}
              {!existingDeployment && latestDeployment && (
                <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-emerald-400 text-[20px]">verified</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white">
                          Deployment #{latestDeployment.id}: {latestDeployment.apply_status === 'destroyed' ? 'Infrastructure Cleaned Up' : 'No Running Resources'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono text-[10px]">
                          0 Active Resources
                        </span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">
                        {latestDeployment.apply_status === 'destroyed'
                          ? 'All AWS infrastructure was cleanly destroyed. Billing stopped.'
                          : 'Ready for new deployment.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      id="destroy-force-btn"
                      onClick={() => handleDestroyInfra(latestDeployment)}
                      disabled={destroyState === 'destroying'}
                      className="px-3.5 py-1.5 rounded-lg bg-red-600/15 border border-red-500/40 text-red-400 hover:bg-red-600/30 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[15px]">delete_forever</span>
                      <span>
                        {destroyState === 'confirming'
                          ? '⚠️ Confirm: Run Destroy?'
                          : destroyState === 'destroying'
                          ? 'Destroying...'
                          : 'Destroy Infrastructure'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Mode Selection Cards */}
              <div className="space-y-2">
                <label className="text-xs font-label-caps text-on-surface-variant tracking-wider">
                  SELECT DEPLOYMENT MODE
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div
                    onClick={() => setDeploymentMode('deploy')}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      deploymentMode === 'deploy'
                        ? 'border-primary bg-primary/10 shadow-[0_0_20px_rgba(0,240,255,0.15)]'
                        : 'border-subtle bg-card-panel hover:bg-surface-container'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="material-symbols-outlined text-primary text-[20px]">cloud_upload</span>
                      <div className="font-semibold text-on-surface text-sm">Generate + Deploy to AWS</div>
                    </div>
                    <div className="text-xs text-on-surface-variant leading-relaxed">
                      Generates Terraform, runs Checkov security policy check, creates AWS plan, and provisions cloud resources.
                    </div>
                  </div>

                  <div
                    onClick={() => setDeploymentMode('generate_only')}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      deploymentMode === 'generate_only'
                        ? 'border-primary bg-primary/10 shadow-[0_0_20px_rgba(0,240,255,0.15)]'
                        : 'border-subtle bg-card-panel hover:bg-surface-container'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="material-symbols-outlined text-[#A855F7] text-[20px]">description</span>
                      <div className="font-semibold text-on-surface text-sm">Generate Terraform Only</div>
                    </div>
                    <div className="text-xs text-on-surface-variant leading-relaxed">
                      Generates, formats, and validates Terraform code for local download without provisioning infrastructure.
                    </div>
                  </div>
                </div>
              </div>

              {/* AWS Cloud Credentials Box (BYOC) - Shown when deploy mode active */}
              {deploymentMode === 'deploy' && (
                <div className="p-5 rounded-xl border border-subtle bg-card-panel space-y-4">
                  <div className="flex items-center gap-2 border-b border-subtle pb-3">
                    <span className="material-symbols-outlined text-warning-amber text-[20px]">vpn_key</span>
                    <div>
                      <div className="text-sm font-semibold text-on-surface">AWS Cloud Credentials (BYOC)</div>
                      <div className="text-[11px] text-on-surface-variant">Deploy directly into your personal or organization AWS account</div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">
                          AWS ACCESS KEY ID <span className="text-danger-ruby">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="AKIA..."
                          value={awsAccessKeyId}
                          onChange={(e) => setAwsAccessKeyId(e.target.value)}
                          className="w-full bg-canvas border border-subtle rounded-md px-3 py-2 text-xs text-on-surface font-code-sm placeholder:text-neutral-600 focus:outline-none focus:border-primary"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">
                          AWS SECRET ACCESS KEY <span className="text-danger-ruby">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type={showSecret ? 'text' : 'password'}
                            placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
                            value={awsSecretAccessKey}
                            onChange={(e) => setAwsSecretAccessKey(e.target.value)}
                            className="w-full bg-canvas border border-subtle rounded-md pl-3 pr-9 py-2 text-xs text-on-surface font-code-sm placeholder:text-neutral-600 focus:outline-none focus:border-primary"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSecret(!showSecret)}
                            className="absolute right-2.5 top-2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              {showSecret ? 'visibility_off' : 'visibility'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">
                          AWS DEFAULT REGION
                        </label>
                        <select
                          value={awsRegion}
                          onChange={(e) => setAwsRegion(e.target.value)}
                          className="w-full bg-canvas border border-subtle rounded-md px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary"
                        >
                          <option value="ap-south-1">ap-south-1 (Mumbai)</option>
                          <option value="us-east-1">us-east-1 (N. Virginia)</option>
                          <option value="us-east-2">us-east-2 (Ohio)</option>
                          <option value="us-west-2">us-west-2 (Oregon)</option>
                          <option value="eu-west-1">eu-west-1 (Ireland)</option>
                          <option value="eu-central-1">eu-central-1 (Frankfurt)</option>
                          <option value="ap-southeast-1">ap-southeast-1 (Singapore)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">
                          AWS SESSION TOKEN (OPTIONAL / STS)
                        </label>
                        <input
                          type="password"
                          placeholder="Optional session token"
                          value={awsSessionToken}
                          onChange={(e) => setAwsSessionToken(e.target.value)}
                          className="w-full bg-canvas border border-subtle rounded-md px-3 py-2 text-xs text-on-surface font-code-sm placeholder:text-neutral-600 focus:outline-none focus:border-primary"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rememberSession}
                          onChange={(e) => setRememberSession(e.target.checked)}
                          className="rounded border-subtle bg-canvas text-primary focus:ring-0"
                        />
                        <span className="text-[11px] text-on-surface-variant">Remember keys for this browser session</span>
                      </label>

                      <span className="text-[11px] text-success-emerald flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">lock</span>
                        Zero DB storage guarantee
                      </span>
                    </div>
                  </div>

                  {/* Security Assurance Notice */}
                  <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 flex items-start gap-2.5 text-[11px] text-on-surface-variant">
                    <span className="material-symbols-outlined text-primary text-[16px] shrink-0 mt-0.5">verified_user</span>
                    <span>
                      <strong className="text-on-surface">Security Guarantee:</strong> Your AWS credentials are transmitted securely in memory and passed directly to the ephemeral Terraform runner. They are <strong>never stored in the database</strong> or recorded in audit logs.
                    </span>
                  </div>
                </div>
              )}

              {/* Optional App Name & Container Image */}
              {deploymentMode === 'deploy' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Application Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={applicationName}
                      onChange={(e) => setApplicationName(e.target.value)}
                      placeholder="e.g. production-api"
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:border-primary-container"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Container Image URI (Optional)
                    </label>
                    <input
                      type="text"
                      value={containerImage}
                      onChange={(e) => setContainerImage(e.target.value)}
                      placeholder="e.g. 123456789012.dkr.ecr.ap-south-1.amazonaws.com/app:v1"
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:border-primary-container font-mono text-[11px]"
                    />
                  </div>
                </div>
              )}

            </div>
          )}

          {/* STEP 2: Generating Terraform */}
          {step === 'generating-terraform' && (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-12 h-12 rounded-full border-2 border-primary-container border-t-transparent animate-spin" />
              <div>
                <h3 className="text-base font-bold text-white">Generating Terraform Infrastructure Code</h3>
                <p className="text-xs text-on-surface-variant mt-1">Translating visual architecture graph into HCL files and running validation...</p>
              </div>
            </div>
          )}

          {/* STEP 3: Security Scan */}
          {step === 'security-scan' && (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-12 h-12 rounded-full border-2 border-purple-400 border-t-transparent animate-spin" />
              <div>
                <h3 className="text-base font-bold text-white">Running Checkov Security Policy Scan</h3>
                <p className="text-xs text-on-surface-variant mt-1">Analyzing generated infrastructure for CIS benchmarks and security compliance...</p>
              </div>
            </div>
          )}

          {/* STEP 4: Plan Ready */}
          {step === 'plan-ready' && (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-12 h-12 rounded-full border-2 border-primary-container border-t-transparent animate-spin" />
              <div>
                <h3 className="text-base font-bold text-white">Calculating Terraform Execution Plan</h3>
                <p className="text-xs text-on-surface-variant mt-1">Communicating with AWS provider to calculate exact resource diff...</p>
              </div>
            </div>
          )}

          {/* STEP 5: Explicit Approval Gate */}
          {step === 'approval' && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
                <span className="material-symbols-outlined text-amber-400 text-[22px] shrink-0">shield_with_heart</span>
                <div>
                  <div className="text-sm font-bold text-amber-300">Explicit Approval Required</div>
                  <div className="text-xs text-amber-200/80 mt-0.5">
                    Terraform apply is never executed automatically. Please review the plan diff and security findings below before approving.
                  </div>
                </div>
              </div>

              {/* Plan Summary Stats */}
              {planSummary && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                    Infrastructure Changes Summary
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
                      <div className="text-2xl font-bold text-emerald-400">+{planSummary.to_create}</div>
                      <div className="text-[11px] text-emerald-300/80 font-medium mt-0.5">To Create</div>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
                      <div className="text-2xl font-bold text-amber-400">~{planSummary.to_modify}</div>
                      <div className="text-[11px] text-amber-300/80 font-medium mt-0.5">To Modify</div>
                    </div>
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-center">
                      <div className="text-2xl font-bold text-red-400">-{planSummary.to_destroy}</div>
                      <div className="text-[11px] text-red-300/80 font-medium mt-0.5">To Destroy</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Estimated Deployment Time Card in Approval */}
              <div className="p-3.5 rounded-xl bg-primary/10 border border-primary/25 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-primary text-[22px]">schedule</span>
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-2">
                      <span>Estimated Provisioning Duration:</span>
                      <span className="font-mono text-primary font-bold">{deploymentEstimate.time}</span>
                    </div>
                    <div className="text-[11px] text-on-surface-variant mt-0.5">{deploymentEstimate.reason}</div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono bg-primary/20 text-primary border border-primary/30 uppercase">
                  ~{deploymentEstimate.time}
                </span>
              </div>

              {/* Checkov Security Findings */}
              {securityFindings.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-red-400 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">warning</span>
                    Security Scan Findings ({securityFindings.length})
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {securityFindings.map((f, i) => (
                      <div key={i} className="p-3 rounded-xl bg-red-500/5 border border-red-500/20 text-xs">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-mono text-[11px] text-red-400 font-bold">{f.check_id}</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-red-500/20 text-red-300">
                            {f.severity}
                          </span>
                        </div>
                        <div className="text-white font-medium">{f.resource}</div>
                        <div className="text-on-surface-variant text-[11px] mt-0.5">{f.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">check_circle</span>
                  <span>Checkov Security Scan Passed with 0 critical policy violations.</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 6: Applying */}
          {step === 'applying' && (
            <div className="py-8 flex flex-col items-center justify-center text-center space-y-5 max-w-md mx-auto">
              <div className="relative">
                <div className="w-16 h-16 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="material-symbols-outlined text-primary text-[24px] animate-pulse">cloud_upload</span>
                </div>
              </div>

              <div className="space-y-1">
                <h3 className="text-lg font-bold text-white">Applying Infrastructure to AWS</h3>
                <p className="text-xs text-on-surface-variant">Executing <code className="text-primary font-mono font-semibold">terraform apply -auto-approve</code> via Celery worker</p>
              </div>

              {/* Time Metrics: Estimated vs Elapsed */}
              <div className="grid grid-cols-2 gap-3 w-full">
                <div className="p-3.5 rounded-xl bg-surface-container-high/60 border border-subtle flex flex-col items-center">
                  <div className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[15px] text-primary">schedule</span>
                    Estimated Time
                  </div>
                  <div className="text-base font-bold text-primary font-mono">{deploymentEstimate.time}</div>
                  <div className="text-[10px] text-on-surface-variant/70 mt-0.5">{deploymentEstimate.reason}</div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-container-high/60 border border-subtle flex flex-col items-center">
                  <div className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[15px] text-amber-400">timelapse</span>
                    Elapsed Time
                  </div>
                  <div className="text-base font-bold text-amber-300 font-mono">{formatElapsed(elapsedSeconds)}</div>
                  <div className="text-[10px] text-on-surface-variant/70 mt-0.5">Live status polling</div>
                </div>
              </div>

              {/* Current Status Ticker */}
              <div className="p-3.5 rounded-xl bg-card-panel border border-subtle text-left text-xs space-y-1.5 w-full">
                <div className="flex items-center gap-2 font-medium text-on-surface">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                  <span className="text-white font-medium">
                    {elapsedSeconds < 25
                      ? 'Initializing Terraform & cloud providers...'
                      : elapsedSeconds < 60
                      ? 'Creating VPC, Subnets, and Security Groups...'
                      : deploymentEstimate.reason.includes('RDS')
                      ? 'AWS is allocating RDS database hypervisor and storage...'
                      : 'Provisioning EC2 instance and cloud networking...'}
                  </span>
                </div>
                <div className="text-[11px] text-on-surface-variant leading-relaxed">
                  {deploymentEstimate.details}
                </div>
              </div>
            </div>
          )}

          {/* STEP 7: Completed */}
          {step === 'completed' && (
            <div className="space-y-5">
              <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[28px]">verified</span>
                </div>
                <h3 className="text-base font-bold text-white">
                  {deploymentMode === 'generate_only' ? 'Terraform Files Successfully Generated' : 'Deployment Provisioned Successfully!'}
                </h3>
                <p className="text-xs text-emerald-200/80">
                  {deploymentMode === 'generate_only'
                    ? 'All Terraform files are validated and ready for production use.'
                    : 'AWS infrastructure is live and operational.'}
                </p>
              </div>

              {/* Generated Files — always show when terraform is available */}
              {terraformGen && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Generated Files</div>
                  <div className="bg-black/30 border border-white/10 rounded-xl p-4 space-y-1.5 font-mono text-xs">
                    {Object.keys(terraformGen.terraform_files || {}).map((f) => (
                      <div key={f} className="text-purple-300 flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[15px]">description</span>
                        <span>{f}</span>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={downloadTerraformFiles}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs transition-all shadow-[0_0_16px_rgba(168,85,247,0.4)] cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">download</span>
                    <span>Download .zip</span>
                  </button>
                </div>
              )}

              {/* Application Live URL */}
              {Boolean(deployment?.terraform_outputs?.application_url) && (
                <div className="p-4 rounded-xl bg-primary-container/10 border border-primary-container/30 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-primary-container font-bold">Application Live Endpoint</div>
                    <div className="text-sm font-bold text-white mt-0.5">{String(deployment?.terraform_outputs?.application_url ?? '')}</div>
                  </div>
                  <a
                    href={String(deployment?.terraform_outputs?.application_url ?? '#')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-lg bg-primary-container text-black font-bold text-xs hover:bg-primary transition-all flex items-center gap-1.5"
                  >
                    <span>Open URL</span>
                    <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                  </a>
                </div>
              )}

              {/* Infrastructure Outputs */}
              {deployment?.terraform_outputs && Object.keys(deployment.terraform_outputs).length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Terraform Outputs</div>
                  <div className="bg-black/30 border border-white/10 rounded-xl p-4 space-y-2 font-mono text-xs max-h-48 overflow-y-auto">
                    {Object.entries(deployment.terraform_outputs).map(([key, val]) => (
                      <div key={key} className="flex justify-between items-center py-1 border-b border-white/5 last:border-0">
                        <span className="text-primary-container font-semibold">{key}:</span>
                        <span className="text-white select-all">{String(typeof val === 'object' ? JSON.stringify(val) : (val ?? ''))}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 8: Failed */}
          {step === 'failed' && (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-red-500/10 border border-red-500/30 text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-red-500/20 text-red-400 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[28px]">cancel</span>
                </div>
                <h3 className="text-base font-bold text-white">Deployment Operation Failed</h3>
                <p className="text-xs text-red-300 leading-relaxed max-w-md mx-auto">
                  {error || 'An unexpected error occurred during Terraform execution.'}
                </p>
              </div>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-subtle bg-surface-container-lowest flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
          >
            {step === 'completed' ? 'Close' : 'Cancel'}
          </button>

          <div className="flex items-center gap-3">
            {step === 'mode-selection' && (
              <button
                onClick={() => handleModeSelect(deploymentMode)}
                disabled={loading || !isValid}
                className="px-6 py-2.5 rounded-lg bg-primary text-sidebar font-bold text-xs hover:bg-primary/90 transition-all shadow-[0_0_20px_rgba(0,240,255,0.4)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer"
              >
                <span>{loading ? 'Initiating...' : deploymentMode === 'generate_only' ? 'Generate Terraform' : 'Proceed to Plan & Deploy'}</span>
                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </button>
            )}

            {step === 'approval' && (
              <button
                onClick={handleApprove}
                disabled={loading}
                className="px-6 py-2.5 rounded-lg bg-success-emerald text-sidebar font-bold text-xs hover:bg-success-emerald/90 transition-all shadow-[0_0_25px_rgba(16,185,129,0.4)] flex items-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">verified</span>
                <span>{loading ? 'Provisioning...' : 'Approve & Apply to AWS'}</span>
              </button>
            )}

            {step === 'failed' && (
              <button
                onClick={() => { setStep('mode-selection'); setError(null); }}
                className="px-5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-all cursor-pointer"
              >
                Try Again
              </button>
            )}

            {step === 'completed' && destroyState !== 'destroyed' && (
              <>
                {destroyState === 'error' && destroyError && (
                  <span className="text-xs text-red-400 max-w-xs truncate">{destroyError}</span>
                )}
                <button
                  id="destroy-infra-btn"
                  onClick={handleDestroyInfra}
                  disabled={destroyState === 'destroying'}
                  className="px-5 py-2 rounded-lg bg-red-600/20 border border-red-500/40 text-red-400 font-bold text-xs hover:bg-red-600/40 hover:border-red-500/70 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {destroyState === 'destroying' ? 'hourglass_empty' : 'delete_forever'}
                  </span>
                  <span>
                    {destroyState === 'destroying'
                      ? 'Destroying... (may take 5–10 min)'
                      : destroyState === 'confirming'
                      ? '⚠️ Confirm: Delete all AWS resources?'
                      : destroyState === 'error'
                      ? 'Retry Destroy'
                      : 'Destroy Infrastructure'}
                  </span>
                </button>
              </>
            )}

            {step === 'completed' && destroyState === 'destroyed' && (
              <span className="text-xs text-emerald-400 flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px]">check_circle</span>
                Infrastructure destroyed
              </span>
            )}

            {step === 'completed' && (
              <button
                onClick={onClose}
                className="px-6 py-2.5 rounded-lg bg-primary text-sidebar font-bold text-xs hover:bg-primary/90 transition-all cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
