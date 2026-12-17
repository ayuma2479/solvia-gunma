import { ArrowDownToLine, AudioLines, Bolt, Box, Bug, Cable, CloudSun, Construction, Droplets, Fan, Fence, FileText, Frame, Gauge, Home, Layers, Lock, Monitor, Mountain, Plug, Power, Radio, Server, ShieldAlert, SolarPanel, Sprout, ToggleRight, Wrench, type LucideIcon } from 'lucide-react'

// 目視項目のイラスト（config/visualItems.ts の icon キー）。現場画面と報告書で同じものを使う。
const icons: Record<string, LucideIcon> = {
  terrain: Mountain, lock: Lock, note: FileText,
  module: SolarPanel, frame: Frame, 'module-back': Layers, mount: Construction, foundation: Layers, bolt: Bolt, ground: ArrowDownToLine, cable: Cable, shade: CloudSun, surroundings: Sprout, roof: Home,
  box: Box, 'box-inside': Bug, terminal: Wrench, switch: ToggleRight, spd: ShieldAlert, seal: Droplets,
  pcs: Server, vent: Fan, noise: AudioLines, display: Monitor, 'pcs-wire': Plug,
  remote: Radio, breaker: Power, meter: Gauge, fence: Fence,
}

export function VisualIcon({ icon, size = 24 }: { icon: string; size?: number }) {
  const Icon = icons[icon] ?? Box
  return <span className="visual-icon" aria-hidden="true"><Icon size={size} strokeWidth={1.6} /></span>
}
