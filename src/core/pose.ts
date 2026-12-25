import {FilesetResolver,PoseLandmarker} from '@mediapipe/tasks-vision';
export async function createPose(mode:'lite'|'heavy'){
 const files=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
 return PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_'+mode+'/float16/1/pose_landmarker_'+mode+'.task',delegate:'CPU'},runningMode:'VIDEO',numPoses:1});
}