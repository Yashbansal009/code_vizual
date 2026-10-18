export interface AWSRegion {
  value: string;
  label: string;
  group: string;
}

export const AWS_REGIONS: AWSRegion[] = [
  // North America
  { value: 'us-east-1', label: 'us-east-1 (N. Virginia)', group: 'North America' },
  { value: 'us-east-2', label: 'us-east-2 (Ohio)', group: 'North America' },
  { value: 'us-west-1', label: 'us-west-1 (N. California)', group: 'North America' },
  { value: 'us-west-2', label: 'us-west-2 (Oregon)', group: 'North America' },
  { value: 'ca-central-1', label: 'ca-central-1 (Central Canada)', group: 'North America' },
  { value: 'ca-west-1', label: 'ca-west-1 (Calgary)', group: 'North America' },

  // Europe
  { value: 'eu-west-1', label: 'eu-west-1 (Ireland)', group: 'Europe' },
  { value: 'eu-west-2', label: 'eu-west-2 (London)', group: 'Europe' },
  { value: 'eu-west-3', label: 'eu-west-3 (Paris)', group: 'Europe' },
  { value: 'eu-central-1', label: 'eu-central-1 (Frankfurt)', group: 'Europe' },
  { value: 'eu-central-2', label: 'eu-central-2 (Zurich)', group: 'Europe' },
  { value: 'eu-north-1', label: 'eu-north-1 (Stockholm)', group: 'Europe' },
  { value: 'eu-south-1', label: 'eu-south-1 (Milan)', group: 'Europe' },
  { value: 'eu-south-2', label: 'eu-south-2 (Spain)', group: 'Europe' },

  // Asia Pacific
  { value: 'ap-south-1', label: 'ap-south-1 (Mumbai)', group: 'Asia Pacific' },
  { value: 'ap-south-2', label: 'ap-south-2 (Hyderabad)', group: 'Asia Pacific' },
  { value: 'ap-southeast-1', label: 'ap-southeast-1 (Singapore)', group: 'Asia Pacific' },
  { value: 'ap-southeast-2', label: 'ap-southeast-2 (Sydney)', group: 'Asia Pacific' },
  { value: 'ap-southeast-3', label: 'ap-southeast-3 (Jakarta)', group: 'Asia Pacific' },
  { value: 'ap-southeast-4', label: 'ap-southeast-4 (Melbourne)', group: 'Asia Pacific' },
  { value: 'ap-northeast-1', label: 'ap-northeast-1 (Tokyo)', group: 'Asia Pacific' },
  { value: 'ap-northeast-2', label: 'ap-northeast-2 (Seoul)', group: 'Asia Pacific' },
  { value: 'ap-northeast-3', label: 'ap-northeast-3 (Osaka)', group: 'Asia Pacific' },
  { value: 'ap-east-1', label: 'ap-east-1 (Hong Kong)', group: 'Asia Pacific' },

  // Middle East & Africa
  { value: 'me-south-1', label: 'me-south-1 (Bahrain)', group: 'Middle East & Africa' },
  { value: 'me-central-1', label: 'me-central-1 (UAE)', group: 'Middle East & Africa' },
  { value: 'il-central-1', label: 'il-central-1 (Tel Aviv)', group: 'Middle East & Africa' },
  { value: 'af-south-1', label: 'af-south-1 (Cape Town)', group: 'Middle East & Africa' },

  // South America
  { value: 'sa-east-1', label: 'sa-east-1 (São Paulo)', group: 'South America' },
];

export const AWS_REGION_GROUPS = Array.from(new Set(AWS_REGIONS.map((r) => r.group)));

