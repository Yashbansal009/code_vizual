import { useEffect, useState, useRef, useMemo } from 'react';
import { Cloud, Loader2, CheckCircle2, Rocket, Trash2, X, ExternalLink, FileDown, Hourglass, AlertTriangle, RefreshCw, FolderArchive, ChevronDown, ChevronUp, Copy, Check, ShieldAlert, Database, KeyRound, WifiOff } from 'lucide-react';
import { ArchitectureService, type AWSCredentials, type DeploymentRecord } from '@/lib/architectureService';
import { AWS_REGIONS, AWS_REGION_GROUPS } from '@/data/regions';
import type { ResourceNode, Connection } from '@/types';
import { generateTerraform } from '@/lib/terraform';
import { downloadZip } from '@/lib/zip';
import { estimateDeploymentTimes } from '@/lib/timeEstimator';
import { explainDeployError, type ExplainedError } from '@/lib/errorExplainer';

interface DeployModalProps {
  open: boolean;
  onClose: () => void;
  onEditArchitecture?: () => void;
  resourceCount: number;
  estimatedCost: number;
  errorCount: number;
  tfMain: string;
  tfFiles?: Record<string, string>;
  backendArchitectureId?: number | null;
  onBackendIdAssigned?: (backendId: number) => void;
  nodes?: ResourceNode[];
  connections?: Connection[];
  projectName?: string;
  defaultRegion?: string;
}

type Mode = 'select' | 'credentials' | 'applying' | 'done' | 'failed' | 'destroying' | 'destroyed' | 'generate-only';
type DestroyState = 'idle' | 'confirming' | 'destroying' | 'destroyed' | 'error';

interface LogEntry {
  time: string;
  message: string;
  level: 'info' | 'success' | 'error';
}

const AWS_DEPLOY_CREDENTIALS_SESSION_KEY = 'cloud-vizual.aws-deploy-credentials.v1';

interface SavedAwsDeployCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
}

function readSavedAwsDeployCredentials(): SavedAwsDeployCredentials | null {
  try {
    const raw = window.sessionStorage.getItem(AWS_DEPLOY_CREDENTIALS_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedAwsDeployCredentials>;
    if (typeof parsed.accessKeyId !== 'string' || typeof parsed.secretAccessKey !== 'string') return null;
    return {
      accessKeyId: parsed.accessKeyId,
      secretAccessKey: parsed.secretAccessKey,
      region: typeof parsed.region === 'string' ? parsed.region : undefined,
    };
  } catch {
    return null;
  }
}

export function DeployModal({
  open,
  onClose,
  onEditArchitecture,
  resourceCount,
  estimatedCost,
  errorCount,
  tfMain,
  tfFiles,
  backendArchitectureId = null,
  onBackendIdAssigned,
  nodes = [],
  connections = [],
  projectName = 'Cloud Architecture',
  defaultRegion = 'ap-south-1',
}: DeployModalProps) {
  const [mode, setMode] = useState<Mode>('select');
  const [existingDeployment, setExistingDeployment] = useState<DeploymentRecord | null>(null);
  const [destroyState, setDestroyState] = useState<DestroyState>('idle');
  const [destroyError, setDestroyError] = useState('');
  const [savedAwsCredentials] = useState(readSavedAwsDeployCredentials);
  const [accessKey, setAccessKey] = useState(savedAwsCredentials?.accessKeyId ?? '');
  const [secretKey, setSecretKey] = useState(savedAwsCredentials?.secretAccessKey ?? '');
  const [useServerAwsCredentials, setUseServerAwsCredentials] = useState(false);
  const [region, setRegion] = useState(defaultRegion || 'ap-south-1');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [endpoint, setEndpoint] = useState('');
  const [outputs, setOutputs] = useState<Record<string, any>>({});
  const [deployProgress, setDeployProgress] = useState(0);
  const [deployStage, setDeployStage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [destroyElapsed, setDestroyElapsed] = useState(0);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [copiedError, setCopiedError] = useState(false);
  const isCancelledRef = useRef(false);
  const deployRequestInFlightRef = useRef(false);

  const timeEstimate = useMemo(() => estimateDeploymentTimes(nodes, resourceCount), [nodes, resourceCount]);
  const estimatedMinutes = timeEstimate.deployMin;
  const explainedError = useMemo(() => explainDeployError(errorMessage), [errorMessage]);
  const explainedDestroyError = useMemo(() => explainDeployError(destroyError), [destroyError]);

  useEffect(() => {
    try {
      if (accessKey.trim() && secretKey.trim()) {
        window.sessionStorage.setItem(AWS_DEPLOY_CREDENTIALS_SESSION_KEY, JSON.stringify({
          accessKeyId: accessKey.trim(),
          secretAccessKey: secretKey.trim(),
          region: region.trim(),
        }));
      } else {
        window.sessionStorage.removeItem(AWS_DEPLOY_CREDENTIALS_SESSION_KEY);
      }
    } catch {
      // Keep the form usable if this browser blocks session storage.
    }
  }, [accessKey, secretKey, region]);

  useEffect(() => {
    let timer: any = null;
    if (destroyState === 'destroying') {
      setDestroyElapsed(0);
      timer = setInterval(() => {
        setDestroyElapsed((prev) => prev + 1);
      }, 1000);
    } else {
      setDestroyElapsed(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [destroyState]);

  // Reset state whenever the modal opens or switching architecture tabs
  useEffect(() => {
    if (!open) {
      isCancelledRef.current = true;
      setUseServerAwsCredentials(false);
      return;
    }

    // syncArchitecture assigns backendArchitectureId during provisioning. Do
    // not treat that assignment as an architecture switch and reset the live
    // workflow UI (which would expose Close and interrupt approval/apply).
    if (deployRequestInFlightRef.current) return;

    isCancelledRef.current = false;
    setMode('select');
    setLogs([]);
    setErrorMessage('');
    setDeployProgress(0);
    setDeployStage('');
    setDestroyState('idle');
    setDestroyError('');
    setExistingDeployment(null);
    setEndpoint('');
    setOutputs({});

    if (defaultRegion) {
      setRegion(defaultRegion);
    }

    // Only load existing deployments if THIS specific project tab has a backend ID
    if (backendArchitectureId) {
      ArchitectureService.listDeployments(backendArchitectureId)
        .then((deployments) => {
          const active = [...deployments]
            .sort((a, b) => b.id - a.id)
            .find((d) => d.status === 'completed' && d.apply_status !== 'destroyed');
          setExistingDeployment(active ?? null);
          if (active?.terraform_outputs) {
            setOutputs(active.terraform_outputs);
            const liveUrl = active.terraform_outputs.application_url || Object.values(active.terraform_outputs)[0];
            if (typeof liveUrl === 'string') setEndpoint(liveUrl);
          }
        })
        .catch(() => setExistingDeployment(null));
    }
  }, [open, backendArchitectureId, defaultRegion]);

  if (!open) return null;

  const addLog = (message: string, level: LogEntry['level'] = 'info') => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev, { time, message, level }]);
  };

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const handleClose = () => {
    // Closing during an active workflow interrupts the client-side plan/apply
    // sequence and can leave a plan_ready deployment blocking future attempts.
    if (deployRequestInFlightRef.current || destroyState === 'destroying') return;

    isCancelledRef.current = true;
    setMode('select');
    setLogs([]);
    setErrorMessage('');
    setEndpoint('');
    setOutputs({});
    setUseServerAwsCredentials(false);
    onClose();
  };

  const runContinuousDeploy = async () => {
    if (deployRequestInFlightRef.current) return;
    deployRequestInFlightRef.current = true;

    setMode('applying');
    setLogs([]);
    setErrorMessage('');
    setOutputs({});
    setEndpoint('');
    isCancelledRef.current = false;

    const credentials: AWSCredentials = {
      accessKeyId: accessKey.trim(),
      secretAccessKey: secretKey.trim(),
      region: region.trim(),
    };

    const localDockerImage = nodes.find((node) =>
      ['ec2', 'asg'].includes(node.kind) && /^sha256:[a-f0-9]{64}$/i.test(String(node.config.docker_image ?? '').trim())
    );
    if (localDockerImage) {
      const message = `Image "${localDockerImage.config.docker_image}" is a local Docker image ID. Push it to a container registry and use a registry image such as username/app:tag; AWS cannot pull an image stored only on this computer.`;
      setErrorMessage(message);
      setDeployStage('Choose a registry image before deploying');
      addLog(message, 'error');
      setMode('failed');
      deployRequestInFlightRef.current = false;
      return;
    }

    try {
      // Step 1: Sync active architecture to backend
      setDeployProgress(10);
      setDeployStage('Connecting to backend & syncing architecture...');
      addLog(`Preparing architecture "${projectName}" for region ${region}...`);

      const syncedArchId = await ArchitectureService.syncArchitecture(
        projectName,
        region,
        nodes,
        connections,
        backendArchitectureId
      );
      onBackendIdAssigned?.(syncedArchId);
      addLog(`Architecture registered with backend (ID #${syncedArchId}) containing ${nodes.length} resource(s).`, 'success');

      if (isCancelledRef.current) return;

      // Step 2: Create deployment record
      setDeployProgress(25);
      setDeployStage('Initializing deployment execution plan...');
      addLog('Creating backend deployment execution task...');
      const deployment = await ArchitectureService.createDeployment(syncedArchId, { mode: 'deploy' });
      addLog(`Deployment record #${deployment.id} initialized.`, 'info');

      if (isCancelledRef.current) return;

      // Step 3: Generate Terraform configuration
      setDeployProgress(40);
      setDeployStage('Generating & validating Terraform configuration...');
      addLog('Compiling visual topology into Terraform files (main.tf, outputs.tf, providers.tf)...');
      await ArchitectureService.generateTerraformForDeployment(deployment.id);
      addLog('Terraform configuration generated and validated.', 'success');

      if (isCancelledRef.current) return;

      // Step 4: Run Terraform Plan on AWS
      setDeployProgress(55);
      setDeployStage(`Executing Terraform plan on AWS (${region})...`);
      addLog(`Connecting to AWS (${region}) with your credentials to calculate resource plan...`);
      await ArchitectureService.runTerraformPlan(deployment.id, credentials);

      let planCompleted = false;
      let planPollAttempts = 0;
      while (!planCompleted && planPollAttempts < 40) {
        if (isCancelledRef.current) return;
        await sleep(2500);
        planPollAttempts++;

        const currentDep = await ArchitectureService.getDeployment(deployment.id);
        if (currentDep.status === 'awaiting_approval' || currentDep.status === 'plan_ready') {
          planCompleted = true;
          const plan = currentDep.plan_summary;
          const toCreate = plan?.to_create ?? resourceCount;
          const toModify = plan?.to_modify ?? 0;
          const toDestroy = plan?.to_destroy ?? 0;
          addLog(`Terraform plan succeeded on AWS: ${toCreate} to create, ${toModify} to modify, ${toDestroy} to destroy.`, 'success');
        } else if (currentDep.status === 'failed') {
          throw new Error(currentDep.error_message || 'Terraform plan failed on AWS.');
        } else {
          addLog(`Terraform plan calculating on AWS... (${planPollAttempts * 2}s)`);
        }
      }

      if (!planCompleted) {
        throw new Error('Terraform plan timed out waiting for AWS response.');
      }

      if (isCancelledRef.current) return;

      // Step 5: Approve deployment
      setDeployProgress(70);
      setDeployStage('Approving deployment plan...');
      addLog('Approving deployment execution...');
      await ArchitectureService.approveDeployment(deployment.id, { reason: 'Auto-approved via Cloud Vizual' });
      addLog('Deployment approved for execution.', 'info');

      if (isCancelledRef.current) return;

      // Step 6: Terraform Apply on AWS
      setDeployProgress(55);
      setDeployStage(`Provisioning resources on AWS (${region})...`);
      addLog(`Executing 'terraform apply' on AWS (${region}). Real-world estimate: ~${timeEstimate.deployTimeStr}${timeEstimate.bottleneck ? ` (paced by ${timeEstimate.bottleneck})` : ''}...`, 'info');
      await ArchitectureService.applyDeployment(deployment.id, credentials);

      let applyCompleted = false;
      let applyPollAttempts = 0;
      const expectedApplySec = Math.max(45, timeEstimate.deploySec * 0.85);
      const maxAttempts = Math.max(120, Math.ceil((timeEstimate.deploySec * 1.5) / 3));

      while (!applyCompleted && applyPollAttempts < maxAttempts) {
        if (isCancelledRef.current) return;
        await sleep(3000);
        applyPollAttempts++;

        const currentDep = await ArchitectureService.getDeployment(deployment.id);
        if (currentDep.status === 'completed') {
          applyCompleted = true;
          setDeployProgress(100);
          setDeployStage('Deployment complete!');
          addLog('Terraform apply succeeded. AWS resources were created; application health is not verified.', 'success');

          const tfOutputs = currentDep.terraform_outputs || {};
          setOutputs(tfOutputs);
          setExistingDeployment(currentDep);

          let liveUrl = tfOutputs.application_url;
          if (!liveUrl) {
            const bucketKey = Object.keys(tfOutputs).find((k) => k.endsWith('_bucket') || k.includes('bucket'));
            if (bucketKey && tfOutputs[bucketKey]) {
              const bName = String(tfOutputs[bucketKey]);
              liveUrl = `https://s3.console.aws.amazon.com/s3/buckets/${encodeURIComponent(bName)}?region=${region}`;
              addLog(`S3 Bucket live: ${bName}`, 'success');
              addLog(`AWS Console Link: ${liveUrl}`, 'info');
            } else {
              const firstVal = Object.values(tfOutputs)[0];
              if (typeof firstVal === 'string' && (firstVal.startsWith('http') || firstVal.startsWith('https'))) {
                liveUrl = firstVal;
              }
            }
          }
          if (liveUrl) setEndpoint(String(liveUrl));

          setMode('done');
          return;
        } else if (currentDep.status === 'failed') {
          throw new Error(currentDep.error_message || 'Terraform apply failed on AWS.');
        } else {
          const elapsedSec = applyPollAttempts * 3;
          const progressRatio = Math.min(0.95, elapsedSec / (expectedApplySec * 1.1));
          const currentProgress = Math.round(55 + progressRatio * 40);
          setDeployProgress(Math.min(95, currentProgress));
          addLog(`Applying infrastructure on AWS... elapsed: ${elapsedSec}s (Est. ~${timeEstimate.deployTimeStr})`);
        }
      }

      if (!applyCompleted) {
        throw new Error('Terraform apply timed out waiting for AWS resources to provision.');
      }
    } catch (err: any) {
      console.error('Deployment error:', err);
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      addLog(`Deployment failed: ${msg}`, 'error');
      setDeployStage('Deployment failed');
      setMode('failed');
    } finally {
      deployRequestInFlightRef.current = false;
    }
  };

  const runDestroy = async () => {
    if (destroyState === 'idle') {
      setDestroyError('');
      setDestroyState('confirming');
      return;
    }
    if ((!accessKey.trim() || !secretKey.trim()) && !useServerAwsCredentials) {
      setDestroyState('confirming');
      setDestroyError('Enter AWS credentials to continue.');
      return;
    }
    if (!existingDeployment) {
      setDestroyState('error');
      setDestroyError('No active deployment record is available for this architecture.');
      return;
    }
    setDestroyState('destroying');
    setDestroyError('');
    setMode('destroying');
    addLog(`Initiating 'terraform destroy' on AWS (${region})...`, 'info');
    addLog(`Estimated teardown duration: ~${timeEstimate.destroyTimeStr}${timeEstimate.bottleneck ? ` (due to ${timeEstimate.bottleneck} safe cleanup)` : ''}...`, 'info');

    const credentials: AWSCredentials | undefined = useServerAwsCredentials ? undefined : {
      accessKeyId: accessKey.trim(),
      secretAccessKey: secretKey.trim(),
      region: region.trim(),
    };
    try {
      const result = await ArchitectureService.destroyDeployment(existingDeployment.id, credentials);
      if (!result.ok) {
        setDestroyState('error');
        setDestroyError(result.error ?? 'Unable to destroy AWS infrastructure.');
        addLog(`Terraform destroy failed: ${result.error}`, 'error');
        setMode('done');
        return;
      }
      setDestroyState('destroyed');
      setMode('destroyed');
      setExistingDeployment(null);
      setEndpoint('');
      setOutputs({});
      setUseServerAwsCredentials(false);
      addLog('Terraform destroy completed successfully! All AWS resources removed.', 'success');
    } catch (error) {
      setDestroyState('error');
      const msg = error instanceof Error ? error.message : 'Unable to destroy AWS infrastructure.';
      setDestroyError(msg);
      addLog(`Terraform destroy failed: ${msg}`, 'error');
      setMode('done');
    }
  };

  const destroyButtonLabel = destroyState === 'confirming'
    ? `⚠️ Confirm Destroy (~${timeEstimate.destroyTimeStr})`
    : destroyState === 'destroying' ? `Destroying on AWS (~${timeEstimate.destroyTimeStr})...` : 'Destroy Infrastructure';

  const downloadOnly = async () => {
    const safeProjectName = (projectName || 'architecture')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'terraform';
    const zipName = `${safeProjectName}-terraform.zip`;

    let filesToZip: Record<string, string> = tfFiles ? { ...tfFiles } : {};

    // If backend architecture exists, attempt to pull backend-generated terraform files
    if (backendArchitectureId) {
      try {
        const backendFiles = await ArchitectureService.getTerraformFiles(backendArchitectureId);
        if (backendFiles && Object.keys(backendFiles).length > 0) {
          filesToZip = { ...filesToZip, ...backendFiles };
        }
      } catch {
        // Fall back gracefully to client-generated bundle
      }
    }

    // If files are missing, generate them client-side
    if (Object.keys(filesToZip).length <= 1 && nodes.length > 0) {
      const generated = generateTerraform(nodes, connections);
      filesToZip = { ...generated.allFiles, ...filesToZip };
    }

    // Ensure main.tf is populated
    if (!filesToZip['main.tf'] && tfMain) {
      filesToZip['main.tf'] = tfMain;
    }

    downloadZip(filesToZip, zipName);
    addLog(`All Terraform files downloaded in ${zipName} (Generate Only mode).`, 'success');
    setMode('generate-only');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={(event) => {
        const clickedBackdrop = event.target === event.currentTarget;
        const operationInProgress = deployRequestInFlightRef.current || destroyState === 'destroying';
        if (clickedBackdrop && !operationInProgress) handleClose();
      }}
    >
      <div className={`w-full ${mode === 'done' ? 'max-w-4xl' : 'max-w-lg'} bg-slate-900 rounded-2xl border border-slate-800 shadow-2xl overflow-hidden`} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-orange-500/15 text-orange-400 flex items-center justify-center">
            <Cloud className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-slate-100">
              {mode === 'done' ? 'AWS Resources Created' : mode === 'failed' ? 'Deployment Failed' : 'Deploy to AWS'}
            </h2>
            <p className="text-[11px] text-slate-400">
              {mode === 'done' ? `AWS resources for "${projectName}" were created` : `Target architecture: "${projectName}" (${resourceCount} resources)`}
            </p>
          </div>
          <button
            onClick={handleClose}
            disabled={deployRequestInFlightRef.current || destroyState === 'destroying'}
            title={deployRequestInFlightRef.current || destroyState === 'destroying' ? 'Wait for the AWS operation to finish' : 'Close'}
            className="text-slate-500 hover:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          {mode === 'select' && (
            <>
              {existingDeployment && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-sm font-semibold text-emerald-300">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      Active Deployment #{existingDeployment.id}
                    </div>
                    <span className="text-[11px] font-normal text-slate-400">
                      Est. destroy: <strong className="text-red-300 font-semibold">~{timeEstimate.destroyTimeStr}</strong>
                    </span>
                  </div>
                  {endpoint && (
                    <a href={endpoint} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 break-all">
                      {endpoint}<ExternalLink className="w-3.5 h-3.5 flex-shrink-0" />
                    </a>
                  )}
                  <p className="text-[11px] text-slate-400">
                    This AWS deployment remains active after app restarts. Destroy it here when you no longer need it.
                  </p>
                  {(destroyState === 'confirming' || destroyState === 'error') && (
                    <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-500/40 text-xs text-red-200 space-y-1">
                      <p className="font-semibold text-red-300">⚠️ Confirm: Destroy all {resourceCount} resources on AWS?</p>
                      <p className="text-[11px] text-red-300/80">
                        This runs <code className="bg-red-950 px-1 py-0.5 rounded text-red-200">terraform destroy</code> on AWS to delete your instances, load balancers, and database.
                      </p>
                      <p className="text-[11px] text-amber-300 font-medium pt-0.5">
                        ⏱️ Estimated duration: ~{timeEstimate.destroyTimeStr}{timeEstimate.bottleneck ? ` (due to ${timeEstimate.bottleneck} safe cleanup)` : ''}
                      </p>
                    </div>
                  )}
                  {(destroyState === 'confirming' || destroyState === 'error') && (
                    <div className="space-y-2 rounded-lg bg-slate-950/50 border border-slate-700 p-3">
                      <p className="text-[11px] text-slate-300">
                        Use backend credentials or enter AWS keys. Browser-entered keys are kept only for this tab session so retries do not ask again.
                      </p>
                      <label className="flex items-start gap-2 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={useServerAwsCredentials}
                          onChange={(e) => { setUseServerAwsCredentials(e.target.checked); setDestroyError(''); }}
                          className="mt-0.5 accent-orange-500"
                        />
                        Use AWS credentials configured in the backend environment (.env)
                      </label>
                      {!useServerAwsCredentials && <>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block" htmlFor="destroy-aws-access-key">
                          AWS Access Key ID
                        </label>
                        <input
                          id="destroy-aws-access-key"
                          type="password"
                          autoComplete="off"
                          value={accessKey}
                          onChange={(e) => { setAccessKey(e.target.value); setDestroyError(''); }}
                          placeholder="AKIA..."
                          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-orange-500 transition-colors font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block" htmlFor="destroy-aws-secret-key">
                          AWS Secret Access Key
                        </label>
                        <input
                          id="destroy-aws-secret-key"
                          type="password"
                          autoComplete="new-password"
                          value={secretKey}
                          onChange={(e) => { setSecretKey(e.target.value); setDestroyError(''); }}
                          placeholder="Enter AWS secret access key"
                          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-orange-500 transition-colors font-mono"
                        />
                      </div>
                      </>}
                      {destroyError && <p className="text-xs text-red-400">{destroyError}</p>}
                      <button
                        type="button"
                        onClick={() => {
                          setDestroyState('idle');
                          setDestroyError('');
                          setUseServerAwsCredentials(false);
                        }}
                        className="text-[11px] text-slate-400 hover:text-slate-200"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <button
                    onClick={runDestroy}
                    disabled={destroyState === 'destroying' || ((destroyState === 'confirming' || destroyState === 'error') && ((!accessKey.trim() || !secretKey.trim()) && !useServerAwsCredentials))}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-600/20 border border-red-500/50 text-red-400 hover:bg-red-600/40 hover:border-red-500 disabled:opacity-60 text-xs font-bold transition-colors"
                  >
                    {destroyState === 'destroying' ? <Hourglass className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    {destroyButtonLabel}
                  </button>
                </div>
              )}
              {destroyState === 'destroyed' && (
                <div className="flex gap-2 rounded-xl bg-slate-800/60 border border-slate-700 p-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-200">Infrastructure Cleaned Up — 0 Active Resources</p>
                    <p className="text-xs text-slate-400 mt-1">All AWS infrastructure for this architecture was cleanly destroyed via Terraform.</p>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={downloadOnly}
                  className="flex flex-col items-center text-center p-4 rounded-xl border-2 border-slate-800 bg-slate-800/30 hover:border-sky-500/60 transition-all group"
                >
                  <FileDown className="w-6 h-6 text-sky-400 mb-2 group-hover:scale-110 transition-transform" />
                  <p className="text-xs font-semibold text-slate-200 mb-0.5">Generate Only</p>
                  <p className="text-[10px] text-slate-400">Download all Terraform files (.zip)</p>
                </button>
                <button
                  onClick={() => setMode('credentials')}
                  className="flex flex-col items-center text-center p-4 rounded-xl border-2 border-slate-800 bg-slate-800/30 hover:border-orange-500/60 transition-all group"
                >
                  <Rocket className="w-6 h-6 text-orange-400 mb-2 group-hover:scale-110 transition-transform" />
                  <p className="text-xs font-semibold text-slate-200 mb-0.5">
                    {existingDeployment ? 'Update / Re-deploy' : 'Deploy Live'}
                  </p>
                  <p className="text-[10px] text-slate-400">Connect AWS and provision real resources</p>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-slate-800/50 border border-slate-800 text-xs text-slate-400">
                <span>{resourceCount} resources</span>
                <span className="text-slate-600">·</span>
                <span className="text-orange-300">~${estimatedCost}/mo</span>
                {errorCount > 0 && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-red-400">{errorCount} errors</span>
                  </>
                )}
                <span className="text-slate-600">·</span>
                <span className="text-sky-300 font-medium">Est. deploy: ~{timeEstimate.deployTimeStr}</span>
                <span className="text-slate-600">·</span>
                <span className="text-red-300/90 font-medium">Est. destroy: ~{timeEstimate.destroyTimeStr}</span>
              </div>
              {timeEstimate.bottleneck && (
                <p className="text-[11px] text-slate-500 px-1">
                  ⏱️ Timings paced by <strong className="text-slate-400">{timeEstimate.bottleneck}</strong> provisioning & teardown.
                </p>
              )}
            </>
          )}

          {mode === 'generate-only' && (
            <>
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-300">
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                Terraform archive (.zip) generated and downloaded!
              </div>

              <div className="rounded-xl bg-slate-800/60 border border-slate-700/60 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <FolderArchive className="w-4 h-4 text-sky-400" />
                  <span>Files included in archive:</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-300 pl-1">
                  <div className="flex items-center gap-1.5"><span className="text-sky-400">📄</span> main.tf</div>
                  <div className="flex items-center gap-1.5"><span className="text-sky-400">📄</span> variables.tf</div>
                  <div className="flex items-center gap-1.5"><span className="text-sky-400">📄</span> outputs.tf</div>
                  <div className="flex items-center gap-1.5"><span className="text-sky-400">📄</span> providers.tf</div>
                  <div className="flex items-center gap-1.5"><span className="text-sky-400">📄</span> versions.tf</div>
                  <div className="flex items-center gap-1.5"><span className="text-amber-400">📄</span> terraform.tfvars.example</div>
                  <div className="flex items-center gap-1.5 col-span-2"><span className="text-emerald-400">📄</span> README.md (Quick start guide)</div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs text-slate-400">
                <p>To deploy this infrastructure using your terminal:</p>
                <code className="block p-2.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-sky-300 text-[11px] select-all">
                  terraform init && terraform plan && terraform apply
                </code>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  onClick={downloadOnly}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-xs font-semibold transition-colors"
                >
                  <FileDown className="w-4 h-4" />
                  Download ZIP Again
                </button>
                <button
                  onClick={() => setMode('select')}
                  className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
                >
                  Back
                </button>
              </div>
            </>
          )}

          {mode === 'credentials' && (
            <>
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-300/90 leading-relaxed">
                AWS credentials are transmitted securely to provision infrastructure for <strong className="text-amber-200">{projectName}</strong> ({resourceCount} resources).
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{accessKey && secretKey ? 'Credentials saved for this browser tab session.' : 'Credentials will be kept for this browser tab session.'}</span>
                {(accessKey || secretKey) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccessKey('');
                      setSecretKey('');
                      try { window.sessionStorage.removeItem(AWS_DEPLOY_CREDENTIALS_SESSION_KEY); } catch { /* storage may be blocked */ }
                    }}
                    className="text-slate-500 hover:text-red-300 transition-colors"
                  >
                    Forget saved keys
                  </button>
                )}
              </div>
              <div className="space-y-3">
                <div>
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">AWS Access Key ID</label>
                  <input
                    type="password"
                    value={accessKey}
                    onChange={(e) => setAccessKey(e.target.value)}
                    placeholder="AKIA..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-orange-500 transition-colors font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">AWS Secret Access Key</label>
                  <input
                    type="password"
                    value={secretKey}
                    onChange={(e) => setSecretKey(e.target.value)}
                    placeholder="••••••••••••••••"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-orange-500 transition-colors font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">Target AWS Region</label>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-orange-500 transition-colors"
                  >
                    {AWS_REGION_GROUPS.map((group) => (
                      <optgroup key={group} label={group} className="bg-slate-900 text-slate-400 font-semibold">
                        {AWS_REGIONS.filter((r) => r.group === group).map((r) => (
                          <option key={r.value} value={r.value} className="bg-slate-800 text-slate-100 font-normal">
                            {r.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setMode('select')} className="flex-1 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition-colors">
                  Back
                </button>
                <button
                  onClick={runContinuousDeploy}
                  disabled={!accessKey || !secretKey || mode === 'applying'}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:bg-slate-800 disabled:text-slate-600 text-white text-sm font-medium transition-colors shadow-lg shadow-orange-500/20"
                >
                  <Rocket className="w-4 h-4" /> Provision on AWS
                </button>
              </div>
            </>
          )}

          {mode === 'applying' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2 text-slate-200 font-medium">
                  <Loader2 className="w-4 h-4 text-orange-400 animate-spin" />
                  <span>{deployStage || 'Deploying resources to AWS...'}</span>
                </div>
                <span className="text-xs font-mono font-semibold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                  {deployProgress}%
                </span>
              </div>
              <div className="w-full bg-slate-800/80 rounded-full h-2 overflow-hidden border border-slate-700/60">
                <div
                  className="h-full bg-gradient-to-r from-orange-500 via-amber-400 to-cyan-400 transition-all duration-500 ease-out"
                  style={{ width: `${deployProgress}%` }}
                />
              </div>
              <div className="px-3.5 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs text-sky-300 flex items-center justify-between">
                <span>Deploying {resourceCount} resources to {region}</span>
                <span className="text-sky-200 font-semibold">Est. ~{timeEstimate.deployTimeStr}</span>
              </div>
              {timeEstimate.bottleneck && (
                <p className="text-[11px] text-slate-400 px-1">
                  ⏳ Provisioning time is paced by <strong className="text-sky-300">{timeEstimate.bottleneck}</strong> (~{timeEstimate.deployTimeStr}).
                </p>
              )}
              <LogView logs={logs} />
            </div>
          )}

          {mode === 'failed' && (
            <div className="space-y-4">
              <DeployErrorCard
                explained={explainedError}
                rawError={errorMessage}
                showDetails={showTechnicalDetails}
                onToggleDetails={() => setShowTechnicalDetails(!showTechnicalDetails)}
                copied={copiedError}
                onCopy={() => {
                  navigator.clipboard.writeText(errorMessage);
                  setCopiedError(true);
                  setTimeout(() => setCopiedError(false), 2000);
                }}
              />
              <LogView logs={logs} />
              <div className="flex gap-2">
                {explainedError.suggestedAction === 'edit_properties' ? (
                  <>
                    <button
                      onClick={() => { handleClose(); onEditArchitecture?.(); }}
                      className="flex-1 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                    >
                      Edit Architecture
                    </button>
                    <button
                      onClick={handleClose}
                      className="flex-1 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                    >
                      Close
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => setMode('credentials')}
                      className="flex-1 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                    >
                      Edit Credentials / Region
                    </button>
                    <button
                      onClick={runContinuousDeploy}
                      disabled={mode === 'applying'}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:bg-slate-800 disabled:text-slate-600 text-white text-xs font-semibold transition-colors shadow-lg shadow-orange-500/20"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Retry Deployment
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {mode === 'done' && (
            <>
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-300">
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                  AWS resources were created. Check the application endpoint after startup completes and the load balancer marks its target healthy.
              </div>

              {endpoint && (
                <div className="rounded-xl bg-cyan-950/60 border border-cyan-500/40 p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wider mb-2">Resource Endpoint / Console</p>
                    <a href={endpoint} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-base font-semibold text-white hover:text-cyan-200 break-all">
                      {endpoint}<ExternalLink className="w-4 h-4 flex-shrink-0 text-cyan-300" />
                    </a>
                  </div>
                  <a
                    href={endpoint}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-sm font-bold transition-colors flex-shrink-0"
                  >
                    Open Resource <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Real Terraform Outputs from AWS</p>
                <div className="rounded-xl bg-slate-950 border border-slate-800 divide-y divide-slate-800 max-h-48 overflow-y-auto font-mono">
                  {Object.keys(outputs).length > 0 ? (
                    Object.entries(outputs).map(([k, v]) => (
                      <OutputRow key={k} label={k} value={typeof v === 'object' ? JSON.stringify(v) : String(v)} />
                    ))
                  ) : (
                    <>
                      <OutputRow label="deployment_region" value={region} />
                      <OutputRow label="resource_count" value={String(resourceCount)} />
                    </>
                  )}
                </div>
              </div>

              <LogView logs={logs} />

              {destroyState === 'confirming' && (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200 space-y-1">
                  <p className="font-semibold text-red-300">⚠️ Confirm: Destroy all {resourceCount} resources on AWS?</p>
                  <p className="text-[11px] text-red-300/80">
                    This will run <code className="bg-red-950 px-1 py-0.5 rounded text-red-200">terraform destroy</code> on AWS to delete your instances, load balancers, and database.
                  </p>
                  <p className="text-[11px] text-amber-300 font-medium pt-0.5">
                    ⏱️ Estimated duration: ~{timeEstimate.destroyTimeStr}{timeEstimate.bottleneck ? ` (due to ${timeEstimate.bottleneck} teardown)` : ''}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Est. teardown: <strong className="text-red-300 font-medium">~{timeEstimate.destroyTimeStr}</strong>
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={runDestroy}
                    disabled={destroyState === 'destroying'}
                    className="flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-red-600/20 border border-red-500/50 text-red-400 hover:bg-red-600/40 disabled:opacity-60 text-xs font-bold transition-colors"
                  >
                    {destroyState === 'destroying' ? <Hourglass className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    {destroyButtonLabel}
                  </button>
                  <button onClick={handleClose} className="px-5 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-sm font-bold transition-colors">
                    Done
                  </button>
                </div>
              </div>
              {destroyState === 'error' && <p className="text-xs text-red-400">{destroyError}</p>}
            </>
          )}

          {mode === 'destroying' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2 text-red-300 font-semibold">
                  <Loader2 className="w-4 h-4 text-red-400 animate-spin" />
                  <span>Tearing down infrastructure on AWS ({region})...</span>
                </div>
                <span className="text-xs font-mono font-semibold text-red-400 bg-red-500/10 px-2 py-0.5 rounded border border-red-500/20">
                  Elapsed: {destroyElapsed}s
                </span>
              </div>

              <div className="w-full bg-slate-800/80 rounded-full h-2 overflow-hidden border border-slate-700/60">
                <div
                  className="h-full bg-gradient-to-r from-red-600 via-amber-500 to-red-400 transition-all duration-500 ease-out animate-pulse"
                  style={{
                    width: `${Math.min(95, Math.max(8, Math.round((destroyElapsed / Math.max(30, timeEstimate.destroySec)) * 95)))}%`,
                  }}
                />
              </div>

              <div className="px-3.5 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-300 flex items-center justify-between">
                <span>Safely removing {resourceCount} resources</span>
                <span className="font-semibold text-red-200">Est. ~{timeEstimate.destroyTimeStr}</span>
              </div>

              {timeEstimate.bottleneck && (
                <p className="text-[11px] text-slate-400 px-1">
                  ℹ️ Teardown is paced by <strong className="text-slate-200">{timeEstimate.bottleneck}</strong> (AWS flushes buffers and detaches interfaces before deleting).
                </p>
              )}

              <LogView logs={logs} />
            </div>
          )}

          {mode === 'destroyed' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-300">
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                All AWS resources destroyed. Billing stopped.
              </div>
              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700 text-xs text-slate-300 space-y-1">
                <p className="font-semibold text-slate-200">Cleanup Summary</p>
                <p className="text-slate-400">All {resourceCount} resources in region <span className="font-mono text-cyan-300">{region}</span> were cleanly deprovisioned via Terraform destroy.</p>
              </div>
              <LogView logs={logs} />
              <button onClick={handleClose} className="w-full px-4 py-2.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-sm font-bold transition-colors">
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function OutputRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs">
      <span className="text-cyan-300 font-mono font-semibold">{label}:</span>
      <span className="text-slate-300 font-mono text-right break-all">{value}</span>
    </div>
  );
}

function LogView({ logs }: { logs: LogEntry[] }) {
  return (
    <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 max-h-44 overflow-y-auto">
      {logs.length === 0 ? (
        <p className="text-xs text-slate-600">Waiting for output...</p>
      ) : (
        <div className="space-y-1 font-mono text-[11px]">
          {logs.map((log, i) => (
            <div key={i} className="flex gap-2">
              <span className="text-slate-600 flex-shrink-0">{log.time}</span>
              <span className={log.level === 'success' ? 'text-emerald-400' : log.level === 'error' ? 'text-red-400' : 'text-slate-400'}>
                {log.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DeployErrorCard({
  explained,
  rawError,
  showDetails,
  onToggleDetails,
  copied,
  onCopy,
}: {
  explained: ExplainedError;
  rawError: string;
  showDetails: boolean;
  onToggleDetails: () => void;
  copied: boolean;
  onCopy: () => void;
}) {
  const getCategoryBadge = (cat: ExplainedError['category']) => {
    switch (cat) {
      case 'quota':
        return { label: 'AWS Quota Limit', icon: <Database className="w-3.5 h-3.5 text-amber-400" /> };
      case 'credentials':
        return { label: 'Authentication Error', icon: <KeyRound className="w-3.5 h-3.5 text-red-400" /> };
      case 'permissions':
        return { label: 'IAM Permissions', icon: <ShieldAlert className="w-3.5 h-3.5 text-orange-400" /> };
      case 'network':
        return { label: 'Networking Conflict', icon: <WifiOff className="w-3.5 h-3.5 text-blue-400" /> };
      case 'stale_resource':
        return { label: 'AWS State Out of Sync', icon: <RefreshCw className="w-3.5 h-3.5 text-yellow-400" /> };
      case 'configuration':
        return { label: 'Configuration Issue', icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" /> };
      default:
        return { label: 'Deployment Error', icon: <AlertTriangle className="w-3.5 h-3.5 text-red-400" /> };
    }
  };

  const badge = getCategoryBadge(explained.category);

  return (
    <div className="rounded-xl bg-red-950/30 border border-red-500/30 overflow-hidden divide-y divide-red-500/20 text-left">
      {/* Header */}
      <div className="p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[11px] font-semibold text-red-300">
            {badge.icon}
            <span>{badge.label}</span>
          </div>
        </div>
        <div>
          <h3 className="text-base font-bold text-red-200">{explained.title}</h3>
          <p className="text-xs text-red-300/90 leading-relaxed mt-1">{explained.summary}</p>
        </div>
      </div>

      {/* Actionable Steps */}
      {explained.actionableSteps.length > 0 && (
        <div className="p-4 bg-slate-900/60 space-y-2">
          <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <span className="text-emerald-400">💡</span> How to fix this:
          </p>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {explained.actionableSteps.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-slate-800 text-slate-400 text-[10px] flex items-center justify-center flex-shrink-0 mt-0.5 font-bold">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Collapsible Technical Details */}
      <div className="p-3 bg-slate-950/80 text-xs">
        <button
          onClick={onToggleDetails}
          className="w-full flex items-center justify-between text-slate-400 hover:text-slate-200 transition-colors py-1"
        >
          <span className="font-mono text-[11px]">
            {showDetails ? 'Hide technical error details' : 'Show technical error details'}
          </span>
          {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {showDetails && (
          <div className="mt-2 space-y-2">
            <div className="relative">
              <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-red-300/80 whitespace-pre-wrap break-all max-h-48 overflow-y-auto select-all">
                {rawError}
              </pre>
              <button
                onClick={onCopy}
                className="absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-300 border border-slate-700 transition-colors"
                title="Copy error"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
