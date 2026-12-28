export function EventText({ children }: { children: string }) {
  return children.split(/(https?:\/\/[^\s<>"“”，。；！？、（）【】]+)/gi).map((part, index) => {
    if (index % 2 === 0) return part
    const href = part.replace(/[.,;!?]+$/, '')
    if (!URL.canParse(href)) return part
    return (
      <span key={index}>
        <a href={href} target="_blank" rel="noopener noreferrer" className="event-link"
          onClick={event => event.stopPropagation()}>{href}</a>
        {part.slice(href.length)}
      </span>
    )
  })
}
