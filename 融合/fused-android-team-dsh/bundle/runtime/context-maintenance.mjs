export const name='android-context-maintenance';
export const inject=['tokenMeter','toolResultPruner','compaction'];

// Run the official replay-safe, model-free reduction before a large model's
// percentage threshold. Durable original results remain in the session log.
export function apply(ctx) {
  const attempts=new WeakMap();
  ctx.on('agent/pre-step',async(event,next)=>{
    if(ctx.tokenMeter.measure(event.agent.session).totalTokens>=60000)ctx.toolResultPruner.pruneSession(event.agent.session);
    const tokens=ctx.tokenMeter.measure(event.agent.session).totalTokens,previous=attempts.get(event.agent);
    // Large advertised context windows otherwise postpone summaries to hundreds
    // of thousands of tokens. Reuse the Host's forced, pairing-safe reduction
    // path at an absolute budget; it records real compaction, not a fake error.
    if(tokens>=90000&&(!previous||(Date.now()-previous.at>=60000&&tokens>=previous.tokens+10000))){
      attempts.set(event.agent,{tokens,at:Date.now()});
      try{await ctx.compaction.compactIfNeeded(event.agent,'context-overflow',event.signal);}
      catch(error){if(event.signal?.aborted)throw error;ctx.logger?.warn?.('Android context reduction failed; original session retained.');}
      if(ctx.tokenMeter.measure(event.agent.session).totalTokens<90000)attempts.delete(event.agent);
    }
    return next();
  });
}
