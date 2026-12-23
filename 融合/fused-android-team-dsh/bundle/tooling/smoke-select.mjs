export const inject=['agentPresets'];
export function apply(ctx){
 ctx.on('agent/created',async({agent})=>{
  if(!agent.session.header.parentSession)await ctx.agentPresets.select(agent,'fused-android-lead-v0001');
 });
}
