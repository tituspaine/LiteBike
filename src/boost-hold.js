// A press owns at most one surge. Keep steering through recharge without
// launching again until the rider lifts and starts a new gesture.
export const HOLD_MS=300
export function startHold(pointer,now,ready,start){
  if(!pointer||pointer.boosted||now-pointer.at<HOLD_MS||!ready())return false
  pointer.boosted=start()!==false
  return pointer.boosted
}
