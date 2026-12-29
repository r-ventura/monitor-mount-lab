/** Manufacturer-independent rigid transforms. Physical mm, radians; X right / Y out / Z up. */
import { add, scale } from './measurements';
import type { Vec3 } from './measurements';
export type Quaternion = [number, number, number, number]; // x, y, z, w; right-handed physical frame
export interface Pose { position: Vec3; orientation: Quaternion }
export interface JointDefinition {
  id: string; parent: string | null; origin: Pose; axis: Vec3;
  limits: { min: number; max: number; status: 'provisional' | 'verified' };
  /** Dependent motion, e.g. an explicitly hypothetical parallelogram follower. */
  mimic?: { joint: string; multiplier: number; offset: number };
}
export interface ArmSpecification { joints: JointDefinition[]; endpoint: { parent: string; offset: Pose } }
export interface JointFrame { pivot: Pose; pose: Pose; axis: Vec3; angle: number }
export const identityPose = (): Pose => ({ position: [0,0,0], orientation: [0,0,0,1] });
export const offsetPose = (position: Vec3): Pose => ({ position, orientation: [0,0,0,1] });
export function multiply(a: Quaternion, b: Quaternion): Quaternion {
  const [x,y,z,w] = a, [X,Y,Z,W] = b;
  return [w*X+x*W+y*Z-z*Y, w*Y-x*Z+y*W+z*X, w*Z+x*Y-y*X+z*W, w*W-x*X-y*Y-z*Z];
}
export function normalize(q: Quaternion): Quaternion {
  const n = Math.hypot(...q);
  if (!Number.isFinite(n) || n < 1e-12) throw new Error('Invalid orientation quaternion');
  return q.map(v => v/n) as Quaternion;
}
export function axisRotation(axis: Vec3, angle: number): Quaternion {
  const n = Math.hypot(...axis);
  if (!Number.isFinite(n) || n < 1e-12 || !Number.isFinite(angle)) throw new Error('Invalid joint axis or angle');
  const s = Math.sin(angle/2)/n;
  return [axis[0]*s,axis[1]*s,axis[2]*s,Math.cos(angle/2)];
}
export function transformVector(q: Quaternion, v: Vec3): Vec3 {
  const r = multiply(multiply(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]);
  return [r[0],r[1],r[2]];
}
export const transformPoint = (pose: Pose, v: Vec3) => add(pose.position,transformVector(pose.orientation,v));
export function compose(a: Pose, b: Pose): Pose {
  return { position: transformPoint(a,b.position), orientation: normalize(multiply(a.orientation,b.orientation)) };
}
export function clampAngle(angle: number, limits: JointDefinition['limits']): number {
  if (![angle,limits.min,limits.max].every(Number.isFinite) || limits.min > limits.max) throw new Error('Invalid angle bounds');
  return Math.max(limits.min,Math.min(limits.max,angle));
}
/** Parents precede children; missing/duplicate parents are rejected, never silently reparented. */
export function forwardKinematics(spec: ArmSpecification, state: Record<string,number>, mounting: Pose = identityPose()) {
  if (!mounting.position.every(Number.isFinite)) throw new Error('Invalid mounting position');
  const mount = { ...mounting, orientation: normalize(mounting.orientation) };
  const joints: Record<string,JointFrame> = Object.create(null);
  for (const joint of spec.joints) {
    if (joints[joint.id] || (joint.parent !== null && !joints[joint.parent])) throw new Error('Invalid joint hierarchy');
    if (!joint.origin.position.every(Number.isFinite)) throw new Error('Invalid fixed offset');
    const pivot = compose(joint.parent === null ? mount : joints[joint.parent].pose,joint.origin);
    const driver = joint.mimic ? joints[joint.mimic.joint] : undefined;
    if (joint.mimic && !driver) throw new Error('Missing preceding mimic driver');
    const requested = joint.mimic ? driver!.angle*joint.mimic.multiplier+joint.mimic.offset : state[joint.id];
    const angle = clampAngle(requested,joint.limits);
    if (joint.mimic && Math.abs(angle-requested)>1e-10) throw new Error('Dependent joint exceeds exploration bounds');
    const local = axisRotation(joint.axis,angle);
    joints[joint.id] = { pivot, angle, axis: transformVector(pivot.orientation,scale(joint.axis,1/Math.hypot(...joint.axis))),
      pose: compose(pivot,{ position: [0,0,0], orientation: local }) };
  }
  const parent = joints[spec.endpoint.parent];
  if (!parent) throw new Error('Missing endpoint parent');
  return { mount, joints, vesa: compose(parent.pose,spec.endpoint.offset) };
}
/** Explicit reflection into the existing cm, Y-up editor scene. Quaternion is axial, hence minus signs. */
export const toScenePoint = ([x,y,z]: Vec3): Vec3 => [x/10,z/10,y/10];
export const toSceneDirection = ([x,y,z]: Vec3): Vec3 => [x,z,y];
export const toSceneQuaternion = ([x,y,z,w]: Quaternion): Quaternion => [-x,-z,-y,w];
