import { getVehicleSpecs } from '../lib/vehicleSpecs'
import type { ContentKind, Editable } from '../lib/api/types'
import { THANKS_SETTING_ID, thanksNames } from '../lib/thanks'

export default function Preview<K extends ContentKind>({ kind, draft, settingId }: { kind: K; draft: Editable<K>; settingId?: string }) {
  if (kind === 'rockets') {
    const value = draft as Editable<'rockets'>
    return <div className="previewBody"><span className="eyebrow">VEHICLES / {value.series || 'SERIES'}</span><h3>{value.name || '기체 이름'}</h3><dl className="vehicleSpecsPreview">{getVehicleSpecs(value).map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value} {item.unit}</dd></div>)}</dl>{value.engines?.length ? <table className="vehicleEnginesPreview"><caption>로켓 모터</caption><thead><tr><th scope="col">종류</th><th scope="col">추력</th><th scope="col">연소 시간</th><th scope="col">개수</th></tr></thead><tbody>{value.engines.map((item, index) => <tr key={index}><th scope="row">{item.type || '모터 종류'}</th><td>{item.thrustN ? `${item.thrustN} Ns` : '—'}</td><td>{item.burnTimeS ? `${item.burnTimeS} s` : '—'}</td><td>{Number.isFinite(item.count) ? item.count : '—'}</td></tr>)}</tbody></table> : null}<p className="previewText">{value.descriptionMd || '설명을 입력하세요.'}</p></div>
  }
  if (kind === 'site' && settingId === THANKS_SETTING_ID) {
    const names = thanksNames((draft as Editable<'site'>).value)
    return <div className="previewBody"><span className="eyebrow">SUPPORT / THANKS TO</span><h3>Thanks to</h3><div className="previewRule"/>{names.length ? <ul className="thanksPreview">{names.map((name, index) => <li key={`${index}-${name}`}>{name}</li>)}</ul> : <p className="previewText">이름이 없으면 공개 페이지에 명단을 표시하지 않습니다.</p>}<p className="hint">{names.length}명</p></div>
  }
  if (kind === 'site') {
    const value = draft as Editable<'site'>
    return <div className="previewBody"><span className="eyebrow">ICAROS / SITE SETTING</span><h3>사이트 문구</h3><div className="previewRule"/><p className="previewText">{value.value || '설정 값을 입력하세요.'}</p></div>
  }
  const value = draft as Editable<'posts'>
  return <article className="previewBody"><span className="eyebrow">POSTS / {value.authorLabel || '작성자'}</span><p>{value.displayDate}</p><h3>{value.title || '글 제목'}</h3><p className="previewText">{value.bodyMd || '본문을 입력하세요.'}</p>{value.attachments.map((item, index) => <p key={`${item.mediaId}-${index}`}>{item.kind === 'pdf' ? 'PDF' : item.kind === 'video' ? '영상' : '이미지'} · {item.title}</p>)}</article>
}
