/**
 * The autopilot's chat: describe a shipment, check the brief, start. (Placeholder until the
 * brief card lands; for now it offers the demo mission.)
 */
import { Play } from 'lucide-react';

import { primaryBtn } from './fields';
import { bootDemo } from './boot';

export function AutopilotChat() {
  return (
    <div className="px-4 py-5 text-[13px] text-muted">
      <p>Describe a shipment in plain English and the autopilot plans it, then shows you each step in the real screens. Nothing is sent without your approval.</p>
      <button className={`${primaryBtn} mt-4`} onClick={() => bootDemo()}>
        <Play size={14} /> Run the demo mission
      </button>
    </div>
  );
}
