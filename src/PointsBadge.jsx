import {useEffect,useState} from 'react'
import {apiRequest as api,isEmployeePreview} from './apiClient.js'
import {useI18n} from './i18n.jsx'
import {pointsWords} from '../shared/employeePointsWords.js'
export default function PointsBadge(){
 const[count,setCount]=useState(0),{language}=useI18n()
 useEffect(()=>{let live=true;const load=async()=>{if(isEmployeePreview())return;try{const r=await api('/api/mobile/points/notifications');if(live)setCount(r.unread||0)}catch{/* The points page displays request errors and supports retry. */}};load();const timer=setInterval(load,30000);window.addEventListener('points-read',load);window.addEventListener('focus',load);return()=>{live=false;clearInterval(timer);window.removeEventListener('points-read',load);window.removeEventListener('focus',load)}},[])
 return count>0?<span className="income-badge points-badge" role="status" aria-label={(pointsWords[language]||pointsWords.en).unread}>{count}</span>:null
}
