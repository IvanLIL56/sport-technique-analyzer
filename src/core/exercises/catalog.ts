import {profiles as squatProfiles,type SquatProfile} from './squat';
export type GymProfile='strict-pull-up'|'kipping-pull-up'|'butterfly-pull-up'|'chest-to-bar'|'bar-muscle-up'|'toes-to-bar'|'hanging-knee-raise'|'hanging-leg-raise';
export type LiftProfile='deadlift'|'strict-press'|'snatch'|'clean'|'jerk'|'push-press';
export type Exercise=SquatProfile|GymProfile|LiftProfile;
export const groups=[
 {label:'Силовые',items:{...squatProfiles,deadlift:'Становая тяга','strict-press':'Жим стоя'}},
 {label:'Тяжёлая атлетика · углы (бета)',items:{snatch:'Рывок',clean:'Взятие на грудь',jerk:'Толчок','push-press':'Швунг'}},
 {label:'Турник · бета',items:{'strict-pull-up':'Строгие подтягивания','kipping-pull-up':'Подтягивания киппингом','butterfly-pull-up':'Подтягивания баттерфляем','chest-to-bar':'Chest-to-bar','bar-muscle-up':'Выход силой на турнике','toes-to-bar':'Toes-to-bar','hanging-knee-raise':'Подъём коленей в висе','hanging-leg-raise':'Подъём прямых ног в висе'}}
];
export function isSquat(ex:Exercise):ex is SquatProfile{return ex==='back-squat'||ex==='front-squat'}
export function isGym(ex:Exercise):ex is GymProfile{return Object.prototype.hasOwnProperty.call(groups[2].items,ex)}
export function isLegGym(ex:Exercise){return ex==='toes-to-bar'||ex==='hanging-knee-raise'||ex==='hanging-leg-raise'}
export type MetricKey='knee'|'hip'|'trunk'|'elbow'|'shoulder'|'leftElbow'|'rightElbow';
export function metricKeys(ex:Exercise):MetricKey[]{
 if(isSquat(ex)||ex==='deadlift')return ['knee','hip','trunk'];
 if(isLegGym(ex))return ['hip','knee','shoulder'];
 if(isGym(ex))return ['elbow','shoulder','hip'];
 return ['elbow','shoulder','knee','hip','trunk'];
}
export function sidePoints(ex:Exercise){return isGym(ex)?[11,13,15,23,25,27]:isSquat(ex)||ex==='deadlift'?[11,23,25,27]:[11,13,15,23,25,27]}
