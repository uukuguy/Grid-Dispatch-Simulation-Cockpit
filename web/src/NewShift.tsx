import type { ReactNode } from 'react'
import { GraduationCap, Save } from 'lucide-react'
import { type DialogProps, teacherRole } from './Dialogs'

export function NewShift({
  p,
  title,
  detail,
  children,
}: {
  p: DialogProps
  title: string
  detail: string
  children: ReactNode
}) {
  return (
    <div className="modalFoot newShift">
      {teacherRole(p) && (
        <button className="secondary openTeacher" onClick={() => p.open('teacher')}>
          <GraduationCap /> 教员控制台
        </button>
      )}
      <small className="saveNotice">
        <Save /> 开始新一局<span>，原进度保留在复盘档案</span>
      </small>
      <div className="chosenTask" aria-live="polite">
        <b>{title}</b>
        <small>{detail}</small>
      </div>
      {children}
    </div>
  )
}
