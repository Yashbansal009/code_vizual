export interface ExplainedError {
  title: string;
  summary: string;
  category: 'credentials' | 'quota' | 'permissions' | 'network' | 'stale_resource' | 'configuration' | 'general';
  actionableSteps: string[];
  suggestedAction?: 'edit_credentials' | 'retry' | 'edit_properties';
  rawSnippet: string;
}

/**
 * Parses raw Terraform, AWS SDK, and backend error outputs into
 * plain-English, easily understandable diagnostics with step-by-step fixes.
 */
export function explainDeployError(rawError: string = ''): ExplainedError {
  const err = String(rawError || '').trim();

  // A local Docker image ID is deterministic: retrying with the same canvas
  // values cannot work because an EC2 host cannot access the developer's daemon.
  if (
    /sha256:[0-9a-f]{64}/i.test(err)
    && /local Docker image ID|cannot pull images stored only|AWS cannot pull/i.test(err)
  ) {
    return {
      title: 'Publish this Docker image before deploying',
      category: 'configuration',
      summary: 'The port settings are not causing this failure. This sha256 image ID exists only on your computer, so EC2 cannot download or run it.',
      actionableSteps: [
        'Tag and push the image to a registry, for example: docker tag <image-id> <user>/<app>:latest, then docker push <user>/<app>:latest.',
        'Replace the Docker Registry Image value with the registry name and tag, such as <user>/<app>:latest or an ECR image URI.',
        'Return to the architecture and choose Update / Re-deploy. Your 8080 ports can stay as entered if the app listens on 8080.',
      ],
      suggestedAction: 'edit_properties',
      rawSnippet: extractKeyErrorLine(err, /sha256:[0-9a-f]{64}/i),
    };
  }

  // 1. RDS / EC2 Free Tier / Instance Quota Exceeded
  if (/InstanceQuotaExceeded|maximum number of instances available with free plan|QuotaExceeded|VpcLimitExceeded/i.test(err)) {
    return {
      title: 'AWS Free Tier Quota Reached',
      category: 'quota',
      summary: 'Your AWS account has reached the maximum number of active database or compute instances allowed on your plan (AWS Free Tier allows only 1 active RDS database at a time).',
      actionableSteps: [
        'Open the AWS RDS Console (or EC2 Console) for this region.',
        'Delete or terminate any existing or stopped test databases/instances.',
        'Wait 2–3 minutes for AWS to release the quota, then click Retry Deployment.',
        'Alternatively, upgrade your AWS account plan if you require multiple concurrent databases.',
      ],
      suggestedAction: 'retry',
      rawSnippet: extractKeyErrorLine(err, /InstanceQuotaExceeded[^\n]*/i),
    };
  }

  // 2. Invalid or Stale AWS Credentials
  if (/InvalidClientTokenId|AuthFailure|SignatureDoesNotMatch|security token included in the request is invalid|The security token included in the request is invalid/i.test(err)) {
    return {
      title: 'AWS Credentials Invalid or Expired',
      category: 'credentials',
      summary: 'AWS could not authenticate your Access Key ID or Secret Access Key. The credentials might be mistyped, inactive, or belonging to another account.',
      actionableSteps: [
        'Check that your AWS Access Key ID starts with AKIA... (or ASIA... if using temporary session keys).',
        'Verify your AWS Secret Access Key has no leading or trailing whitespace.',
        'Ensure the credentials have not been deactivated in the AWS IAM Console.',
      ],
      suggestedAction: 'edit_credentials',
      rawSnippet: extractKeyErrorLine(err, /(?:InvalidClientTokenId|AuthFailure)[^\n]*/i),
    };
  }

  // 3. IAM Permission Denied / UnauthorizedOperation
  if (/UnauthorizedOperation|AccessDenied|is not authorized to perform|User: .* is not authorized/i.test(err)) {
    return {
      title: 'AWS Permission Denied (IAM)',
      category: 'permissions',
      summary: 'Your AWS IAM user does not have sufficient permissions to create or manage the requested cloud resources.',
      actionableSteps: [
        'Open the AWS IAM Console and locate your IAM User.',
        'Attach the AdministratorAccess policy (for personal/demo accounts), or attach service-specific policies: AmazonEC2FullAccess, AmazonRDSFullAccess, AmazonVPCFullAccess.',
        'Click Retry Deployment once permissions are attached in AWS.',
      ],
      suggestedAction: 'retry',
      rawSnippet: extractKeyErrorLine(err, /(?:UnauthorizedOperation|AccessDenied|is not authorized)[^\n]*/i),
    };
  }

  // 4. Subnet CIDR Conflict
  if (/InvalidSubnet\.Conflict|conflicts with another subnet/i.test(err)) {
    return {
      title: 'Subnet IP Address Conflict',
      category: 'network',
      summary: 'The IP range (CIDR) assigned to a subnet overlaps with an existing subnet in this VPC (e.g. 10.0.1.0/24).',
      actionableSteps: [
        'Select the Subnet node on the canvas.',
        'In the Properties panel on the right, change the CIDR Block to a non-conflicting range (e.g., 10.0.3.0/24 or 10.0.4.0/24).',
        'Click Deploy to apply the new IP block.',
      ],
      suggestedAction: 'edit_properties',
      rawSnippet: extractKeyErrorLine(err, /conflicts with another subnet[^\n]*/i),
    };
  }

  // 5. Stale Resource ARN (e.g. Load Balancer was deleted on AWS, but Terraform state had it)
  if (/is not a valid load balancer ARN|ResourceNotFound|NoSuchEntity/i.test(err)) {
    return {
      title: 'Resource Out of Sync with AWS',
      category: 'stale_resource',
      summary: 'A cloud resource was deleted or modified directly in the AWS Console, causing the deployment state to be out of sync.',
      actionableSteps: [
        'CloudVisual has automatically refreshed the deployment state.',
        'Click Retry Deployment to let Terraform recreate the missing resource on AWS.',
      ],
      suggestedAction: 'retry',
      rawSnippet: extractKeyErrorLine(err, /(?:is not a valid load balancer ARN|ResourceNotFound)[^\n]*/i),
    };
  }

  // 6. HTTPS without ACM Certificate
  if (/certificate_arn|CertificateNotFound|ACM/i.test(err)) {
    return {
      title: 'Missing SSL Certificate for HTTPS',
      category: 'configuration',
      summary: 'The Load Balancer is configured for HTTPS (port 443), but AWS requires a valid ACM SSL Certificate ARN.',
      actionableSteps: [
        'Select the Load Balancer on the canvas and change the Protocol to HTTP (port 80) for immediate deployment without a certificate.',
        'Alternatively, request a free SSL certificate in AWS Certificate Manager (ACM) and paste the ARN into the properties.',
      ],
      suggestedAction: 'edit_properties',
      rawSnippet: extractKeyErrorLine(err, /certificate[^\n]*/i),
    };
  }

  // 7. Unsupported Instance Type or AZ
  if (/Unsupported|is not supported in availability zone/i.test(err)) {
    return {
      title: 'Instance Type Not Available in this Zone',
      category: 'configuration',
      summary: 'The selected instance type (e.g. t3.micro) is not offered by AWS in the chosen Availability Zone or region.',
      actionableSteps: [
        'Select the EC2 or RDS resource on the canvas.',
        'In the Properties panel, change the Availability Zone (e.g., to zone "a" or "b") or pick a widely supported instance type (e.g. t3.micro or t2.micro).',
      ],
      suggestedAction: 'edit_properties',
      rawSnippet: extractKeyErrorLine(err, /not supported[^\n]*/i),
    };
  }

  // 8. General / Fallback
  return {
    title: 'Deployment Failed on AWS',
    category: 'general',
    summary: extractCleanErrorMessage(err),
    actionableSteps: [
      'Review the technical error details below to see the exact message returned by AWS.',
      'Check that your AWS credentials have permission to create the resources in your architecture.',
      'Click Retry Deployment to re-run the plan and apply.',
    ],
    suggestedAction: 'retry',
    rawSnippet: err.slice(0, 500),
  };
}

function extractKeyErrorLine(fullText: string, regex: RegExp): string {
  const match = fullText.match(regex);
  if (match) return match[0].trim();
  return fullText.slice(0, 300);
}

function extractCleanErrorMessage(fullText: string): string {
  if (!fullText) return 'An unexpected error occurred while executing Terraform on AWS.';
  
  // Look for standard Terraform error patterns like "Error: ..."
  const errorMatch = fullText.match(/Error:\s*([^\n]+(?:\n\s+[^\n]+)*)/i);
  if (errorMatch && errorMatch[1]) {
    return errorMatch[1].replace(/\s+/g, ' ').trim().slice(0, 250);
  }

  // Fallback to first non-empty lines
  const lines = fullText.split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (line.toLowerCase().includes('error') || line.toLowerCase().includes('failed')) {
      return line.slice(0, 200);
    }
  }

  return lines[0]?.slice(0, 200) || 'An unexpected error occurred while executing Terraform on AWS.';
}
