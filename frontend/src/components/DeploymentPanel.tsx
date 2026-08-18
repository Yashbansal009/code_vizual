import { useEffect, useState } from 'react';
import {
  Deployment,
  TerraformGeneration,
  CheckovFinding,
} from '../types';
import { ArchitectureService } from '../services/api';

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
  const [deploymentMode, setDeploymentMode] = useState<'generate_only' | 'deploy'>('generate_only');
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [terraformGen, setTerraformGen] = useState<TerraformGeneration | null>(null);
  const [securityFindings, setSecurityFindings] = useState<CheckovFinding[]>([]);
  const [planSummary, setPlanSummary] = useState<{ to_create: number; to_modify: number; to_destroy: number } | null>(null);
  const [applicationName, setApplicationName] = useState('');
  const [containerImage, setContainerImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleModeSelect = async (mode: 'generate_only' | 'deploy') => {
    if (!isValid) {
      setError('Cannot deploy: Architecture has validation errors. Please fix them first.');
      return;
    }

    setDeploymentMode(mode);
    setLoading(true);
    setError(null);

    try {
      // Create deployment
      const deployRes = await ArchitectureService.createDeployment(architectureId, {
        mode,
        application_name: mode === 'deploy' ? applicationName : undefined,
        container_image: mode === 'deploy' ? containerImage : undefined,
      });

      setDeployment(deployRes);
      setStep('generating-terraform');

      // Generate terraform
      const genRes = await ArchitectureService.generateTerraformForDeployment(deployRes.id);
      if (!genRes.ok) {
        setError(genRes.error || 'Failed to generate terraform');
        setStep('failed');
        setLoading(false);
        return;
      }

      setTerraformGen(genRes);
      setStep('terraform-ready');

      // If generate_only, we're done
      if (mode === 'generate_only') {
        setStep('completed');
        setLoading(false);
        return;
      }

      // Otherwise, proceed with security scan
      setStep('security-scan');
      await runSecurityScan(deployRes.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      setStep('failed');
    } finally {
      setLoading(false);
    }
  };

  const runSecurityScan = async (deployId: number) => {
    try {
      const scanRes = await ArchitectureService.runSecurityScan(deployId);
      if (!scanRes.ok) {
        setError(scanRes.error || 'Security scan failed');
        return;
      }

      // Poll for results
      let findings: CheckovFinding[] = [];
      let passed = true;
      let attempts = 0;

      while (attempts < 10) {
        const resultsRes = await ArchitectureService.getSecurityScanResults(deployId);
        findings = resultsRes.findings || [];
        passed = resultsRes.checkov_passed !== false;

        if (passed && findings.length === 0) break;
        if (!passed && findings.length > 0) break;

        await new Promise((r) => setTimeout(r, 1000));
        attempts++;
      }

      setSecurityFindings(findings);
      setStep('plan-ready');

      // Proceed with terraform plan
      await runTerraformPlan(deployId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Security scan failed');
      setStep('failed');
    }
  };

  const runTerraformPlan = async (deployId: number) => {
    try {
      const planRes = await ArchitectureService.runTerraformPlan(deployId);
      if (!planRes.ok) {
        setError(planRes.error || 'Terraform plan failed');
        setStep('failed');
        return;
      }

      // Poll for plan results
      let summary = null;
      let attempts = 0;

      while (attempts < 15) {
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

    try {
      const approveRes = await ArchitectureService.approveDeployment(deployment.id, {
        reason: 'Approved via UI',
        security_override: false,
      });

      if (!approveRes.ok) {
        setError(approveRes.error || 'Approval failed');
        return;
      }

      setDeployment(approveRes);
      setStep('applying');

      // Run terraform apply
      const applyRes = await ArchitectureService.applyDeployment(deployment.id);
      if (!applyRes.ok) {
        setError(applyRes.error || 'Terraform apply failed');
        setStep('failed');
        return;
      }

      // Poll for apply results
      let attempts = 0;
      while (attempts < 30) {
        const statusRes = await ArchitectureService.getDeployment(deployment.id);
        if (statusRes.status === 'completed') {
          setDeployment(statusRes);
          setStep('completed');
          break;
        }

        if (statusRes.status === 'failed') {
          setDeployment(statusRes);
          setError(statusRes.error_message || 'Deployment failed');
          setStep('failed');
          break;
        }

        await new Promise((r) => setTimeout(r, 2000));
        attempts++;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deployment failed');
      setStep('failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="deployment-panel">
      <div className="deployment-header">
        <h2>Deploy: {architectureName}</h2>
        <button className="close-btn" onClick={onClose}>✕</button>
      </div>

      {error && <div className="error-message">{error}</div>}

      {/* Step: Mode Selection */}
      {step === 'mode-selection' && (
        <div className="deployment-step">
          <h3>Choose Deployment Mode</h3>
          <p>Decide how to proceed with this architecture:</p>

          {deploymentMode === 'deploy' && (
            <div className="app-config-form">
              <label>
                Application Name (optional)
                <input
                  type="text"
                  value={applicationName}
                  onChange={(e) => setApplicationName(e.target.value)}
                  placeholder="e.g., demo-app"
                />
              </label>
              <label>
                ECR Image URI (required for app deployment)
                <input
                  type="text"
                  value={containerImage}
                  onChange={(e) => setContainerImage(e.target.value)}
                  placeholder="e.g., 123456789012.dkr.ecr.ap-south-1.amazonaws.com/demo-app:v1"
                />
              </label>
            </div>
          )}

          <div className="mode-buttons">
            <button
              className={`mode-btn ${deploymentMode === 'generate_only' ? 'active' : ''}`}
              onClick={() => setDeploymentMode('generate_only')}
              disabled={loading}
            >
              Generate Terraform Only
            </button>
            <button
              className={`mode-btn ${deploymentMode === 'deploy' ? 'active' : ''}`}
              onClick={() => setDeploymentMode('deploy')}
              disabled={loading}
            >
              Generate + Deploy
            </button>
          </div>

          <button
            className="action-btn primary"
            onClick={() => handleModeSelect(deploymentMode)}
            disabled={loading || !isValid}
          >
            {loading ? 'Processing...' : 'Continue'}
          </button>
        </div>
      )}

      {/* Step: Generating Terraform */}
      {step === 'generating-terraform' && (
        <div className="deployment-step">
          <h3>Generating Terraform...</h3>
          <div className="spinner"></div>
          <p>Generating Terraform configuration files...</p>
        </div>
      )}

      {/* Step: Terraform Ready */}
      {step === 'terraform-ready' && deploymentMode === 'generate_only' && (
        <div className="deployment-step">
          <h3>✓ Terraform Generated</h3>
          <p>Terraform files have been successfully generated and validated.</p>
          {terraformGen && (
            <div className="terraform-files-list">
              <h4>Generated Files:</h4>
              <ul>
                <li><code>main.tf</code></li>
                <li><code>variables.tf</code></li>
                <li><code>outputs.tf</code></li>
                <li><code>providers.tf</code></li>
                <li><code>versions.tf</code></li>
              </ul>
            </div>
          )}
          <div className="action-buttons">
            <button className="action-btn primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      )}

      {/* Step: Security Scan */}
      {step === 'security-scan' && (
        <div className="deployment-step">
          <h3>Running Security Scan...</h3>
          <div className="spinner"></div>
          <p>Scanning Terraform with Checkov...</p>
        </div>
      )}

      {/* Step: Plan Ready */}
      {step === 'plan-ready' && (
        <div className="deployment-step">
          <h3>Terraform Plan Ready</h3>

          {securityFindings.length > 0 && (
            <div className="security-findings">
              <h4>⚠️ Security Findings ({securityFindings.length})</h4>
              <ul className="findings-list">
                {securityFindings.map((f, i) => (
                  <li key={i} className={`finding-${f.severity.toLowerCase()}`}>
                    <strong>{f.check_id}</strong> [{f.severity}]
                    <br />
                    Resource: <code>{f.resource}</code>
                    <br />
                    {f.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {planSummary && (
            <div className="plan-summary">
              <h4>Resources to be created/modified:</h4>
              <div className="summary-stats">
                <div className="stat create">
                  <span className="label">To Create:</span>
                  <span className="value">{planSummary.to_create}</span>
                </div>
                <div className="stat modify">
                  <span className="label">To Modify:</span>
                  <span className="value">{planSummary.to_modify}</span>
                </div>
                <div className="stat destroy">
                  <span className="label">To Destroy:</span>
                  <span className="value">{planSummary.to_destroy}</span>
                </div>
              </div>
            </div>
          )}

          <p className="warning">
            Review the plan above carefully. This will create or modify AWS infrastructure.
          </p>
        </div>
      )}

      {/* Step: Approval */}
      {step === 'approval' && (
        <div className="deployment-step">
          <h3>Ready for Approval</h3>
          <p>Review the Terraform plan and security findings above.</p>
          <p className="warning">
            <strong>⚠️ WARNING:</strong> Clicking "Approve & Apply" will create/modify AWS resources.
          </p>
          <div className="action-buttons">
            <button
              className="action-btn secondary"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              className="action-btn danger"
              onClick={handleApprove}
              disabled={loading || !deployment}
            >
              {loading ? 'Applying...' : 'Approve & Apply'}
            </button>
          </div>
        </div>
      )}

      {/* Step: Applying */}
      {step === 'applying' && (
        <div className="deployment-step">
          <h3>Applying Infrastructure...</h3>
          <div className="spinner"></div>
          <p>Running terraform apply...</p>
        </div>
      )}

      {/* Step: Completed */}
      {step === 'completed' && (
        <div className="deployment-step">
          <h3>✓ Deployment Successful</h3>
          {deployment?.terraform_outputs && (
            <div className="deployment-outputs">
              <h4>Infrastructure Outputs:</h4>
              <div className="outputs-list">
                {Object.entries(deployment.terraform_outputs).map(([key, value]) => (
                  <div key={key} className="output-item">
                    <strong>{key}:</strong>
                    <code>{String(value)}</code>
                  </div>
                ))}
              </div>
            </div>
          )}
          {deployment?.terraform_outputs?.application_url && (
            <div className="app-url">
              <h4>Application URL:</h4>
              <a href={String(deployment.terraform_outputs.application_url)} target="_blank" rel="noopener noreferrer">
                {deployment.terraform_outputs.application_url}
              </a>
            </div>
          )}
          <button className="action-btn primary" onClick={onClose}>
            Close
          </button>
        </div>
      )}

      {/* Step: Failed */}
      {step === 'failed' && (
        <div className="deployment-step error">
          <h3>✗ Deployment Failed</h3>
          <p className="error-details">{error || 'An unknown error occurred'}</p>
          <div className="action-buttons">
            <button className="action-btn secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
