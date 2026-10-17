import { Handle, Position } from 'reactflow';
import type { NodeProps } from 'reactflow';
import type { ResourceNodeData } from '../types';

export function ResourceNode({ data, selected }: NodeProps<ResourceNodeData>) {
  const getIcon = (type: string, providerType?: string) => {
    switch (providerType) {
      case 'aws_lambda_function': return 'functions';
      case 'aws_autoscaling_group': return 'expand';
      case 'aws_s3_bucket': return 'folder';
      case 'aws_rds_instance': return 'storage';
      case 'aws_vpc': return 'hub';
      case 'aws_subnet': return 'grid_view';
      case 'aws_internet_gateway': return 'public';
      case 'aws_lb': return 'alt_route';
      case 'aws_security_group': return 'shield';
      case 'aws_iam_role': return 'badge';
      case 'aws_cloudwatch': return 'monitoring';
      default:
        break;
    }
    switch (type) {
      case 'compute': return 'memory';
      case 'database': return 'storage';
      case 'storage': return 'folder';
      case 'network': return 'hub';
      case 'security': return 'shield';
      case 'load_balancer': return 'alt_route';
      case 'identity': return 'badge';
      case 'monitoring': return 'monitoring';
      case 'scaling': return 'expand';
      default: return 'cloud';
    }
  };

  const getCategoryColor = (type: string, providerType?: string) => {
    if (providerType?.includes('lambda') || providerType?.includes('instance') || type === 'compute') {
      return { border: 'border-warning-amber', bg: 'bg-warning-amber/20', text: 'text-warning-amber', bar: 'bg-warning-amber' };
    }
    if (providerType?.includes('rds') || type === 'database') {
      return { border: 'border-primary', bg: 'bg-primary/20', text: 'text-primary', bar: 'bg-primary' };
    }
    if (providerType?.includes('vpc') || providerType?.includes('subnet') || type === 'network') {
      return { border: 'border-[#A855F7]', bg: 'bg-[#A855F7]/20', text: 'text-[#A855F7]', bar: 'bg-[#A855F7]' };
    }
    if (providerType?.includes('security') || type === 'security') {
      return { border: 'border-danger-ruby', bg: 'bg-danger-ruby/20', text: 'text-danger-ruby', bar: 'bg-danger-ruby' };
    }
    return { border: 'border-primary', bg: 'bg-primary/20', text: 'text-primary', bar: 'bg-primary' };
  };

  const iconName = getIcon(data.type, data.providerType);
  const colorTheme = getCategoryColor(data.type, data.providerType);
  const props = data.properties || {};

  const renderDetails = () => {
    switch (data.providerType) {
      case 'aws_instance':
        const appSource = props.docker_image || props.git_repo || props.container_image;
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">type</span><span className="text-primary font-mono">{String(props.instance_type ?? 't3.medium')}</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">ami</span><span className="text-on-surface font-mono truncate ml-2 max-w-[120px]">{String(props.ami ?? 'ami-0c55b1...')}</span></div>
            {Boolean(appSource) && (
              <div className="flex justify-between items-center pt-1 mt-1 border-t border-subtle/50">
                <span className="text-emerald-400 flex items-center gap-1 text-[10px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse"></span>app
                </span>
                <span className="text-emerald-300 font-mono text-[10px] truncate ml-2 max-w-[110px]" title={String(appSource)}>
                  {String(appSource)}
                </span>
              </div>
            )}
          </>
        );
      case 'aws_autoscaling_group':
        const asgApp = props.docker_image || props.git_repo;
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">capacity</span><span className="text-primary font-mono">{String(props.desired_capacity ?? 2)} (min {String(props.min_size ?? 1)})</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">type</span><span className="text-on-surface font-mono">{String(props.instance_type ?? 't3.medium')}</span></div>
            {Boolean(asgApp) && (
              <div className="flex justify-between items-center pt-1 mt-1 border-t border-subtle/50">
                <span className="text-emerald-400 flex items-center gap-1 text-[10px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse"></span>app
                </span>
                <span className="text-emerald-300 font-mono text-[10px] truncate ml-2 max-w-[110px]" title={String(asgApp)}>
                  {String(asgApp)}
                </span>
              </div>
            )}
          </>
        );
      case 'aws_lambda_function':
        const isLambdaHttp = props.enable_function_url || props.deploy_app;
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">runtime</span><span className="text-primary font-mono">{String(props.runtime ?? 'python3.12')}</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">handler</span><span className="text-on-surface font-mono truncate ml-2 max-w-[120px]">{String(props.handler ?? 'lambda_handler')}</span></div>
            {Boolean(isLambdaHttp) && (
              <div className="flex justify-between items-center pt-1 mt-1 border-t border-subtle/50">
                <span className="text-emerald-400 flex items-center gap-1 text-[10px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse"></span>http
                </span>
                <span className="text-emerald-300 font-mono text-[10px] truncate ml-2 max-w-[110px]">
                  live endpoint
                </span>
              </div>
            )}
          </>
        );
      case 'aws_rds_instance':
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">engine</span><span className="text-primary font-mono uppercase">{String(props.engine ?? 'postgres')}</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">class</span><span className="text-on-surface font-mono">{String(props.instance_class ?? 'db.t3.micro')}</span></div>
          </>
        );
      case 'aws_s3_bucket':
        const isWeb = props.website_hosting || props.deploy_frontend;
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">versioning</span><span className="text-success-emerald font-mono">{String(props.versioning ?? 'Enabled')}</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">encryption</span><span className="text-on-surface font-mono">{String(props.encryption ?? 'AES256')}</span></div>
            {Boolean(isWeb) && (
              <div className="flex justify-between items-center pt-1 mt-1 border-t border-subtle/50">
                <span className="text-emerald-400 flex items-center gap-1 text-[10px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse"></span>spa
                </span>
                <span className="text-emerald-300 font-mono text-[10px] truncate ml-2 max-w-[110px]">
                  static web app
                </span>
              </div>
            )}
          </>
        );
      case 'aws_vpc':
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">cidr</span><span className="text-primary font-mono">{String(props.cidr_block ?? '10.0.0.0/16')}</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">dns</span><span className="text-success-emerald font-mono">Enabled</span></div>
          </>
        );
      case 'aws_lb':
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">type</span><span className="text-primary font-mono">{String(props.load_balancer_type ?? 'application')}</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">port</span><span className="text-on-surface font-mono">{String(props.port ?? 80)} ({String(props.protocol ?? (props.port === 443 ? 'HTTPS' : 'HTTP'))})</span></div>
          </>
        );
      case 'aws_subnet':
        return (
          <>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">cidr</span><span className="text-primary font-mono">{String(props.cidr_block ?? '10.0.1.0/24')}</span></div>
            <div className="flex justify-between items-center"><span className="text-on-surface-variant">az</span><span className="text-on-surface font-mono">{String(props.availability_zone ?? 'ap-south-1a')}</span></div>
          </>
        );
      default:
        return (
          <>
            {Object.keys(props).length > 0 ? (
              Object.entries(props).slice(0, 2).map(([key, val]) => (
                <div key={key} className="flex justify-between items-center">
                  <span className="text-on-surface-variant capitalize">{key.replace(/_/g, ' ')}</span>
                  <span className="text-on-surface font-mono truncate max-w-[120px]">{String(val)}</span>
                </div>
              ))
            ) : (
              <div className="text-[11px] text-on-surface-variant italic">Default configuration</div>
            )}
          </>
        );
    }
  };

  return (
    <div
      className={`relative w-[230px] glass-panel rounded-lg shadow-xl z-10 flex flex-col cursor-pointer transition-all duration-200 group ${
        selected ? 'border-primary shadow-[0_0_20px_rgba(0,240,255,0.3)]' : 'hover:border-white/20'
      }`}
    >
      {/* Category Left Strip */}
      <div className={`absolute left-0 top-0 bottom-0 w-1 ${colorTheme.bar} rounded-l-lg`} />

      {/* Header */}
      <div className="p-3 pl-4 border-b border-subtle flex items-center justify-between bg-black/20 rounded-t-lg">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`w-6 h-6 rounded ${colorTheme.bg} ${colorTheme.text} flex items-center justify-center border border-white/10 shrink-0`}>
            <span className="material-symbols-outlined text-[14px]">{iconName}</span>
          </div>
          <div className="min-w-0">
            <span className="font-medium text-[13px] text-on-surface truncate block">{data.label}</span>
            {data.providerType && (
              <span className="text-[10px] text-on-surface-variant font-mono truncate block">{data.providerType}</span>
            )}
          </div>
        </div>
        <div className="w-2 h-2 rounded-full bg-success-emerald shadow-[0_0_5px_#10B981] shrink-0" title="Running" />
      </div>

      {/* Body Properties */}
      <div className="p-3 pl-4 flex flex-col gap-1.5 font-code-sm text-[11px]">
        {renderDetails()}
      </div>

      {/* Delete Action on Hover */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          data.onDelete?.();
        }}
        className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-2.5 -right-2.5 bg-danger-ruby/20 text-danger-ruby border border-danger-ruby/40 w-5 h-5 rounded-full flex items-center justify-center text-[10px] hover:bg-danger-ruby hover:text-white z-30 shadow-md cursor-pointer"
        title="Delete Node"
      >
        ✕
      </button>

      {/* Connection Handles */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-primary !border !border-canvas !shadow-[0_0_8px_rgba(0,240,255,0.8)] cursor-crosshair"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-primary !border !border-canvas !shadow-[0_0_8px_rgba(0,240,255,0.8)] cursor-crosshair"
      />
    </div>
  );
}

