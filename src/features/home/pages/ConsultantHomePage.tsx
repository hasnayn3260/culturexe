import { CalendarClock, Lightbulb, MessageSquareText, ShieldAlert } from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'

import HomeNotificationFeed from '../components/HomeNotificationFeed'
import { useHomeFeed } from '../hooks/useHomeFeed'
import type { HomeFeedDestination } from '../types'

type ConsultantHomePageProps = {
  displayName: string
  onNavigate: (destination: HomeFeedDestination) => void
}

export default function ConsultantHomePage({ displayName, onNavigate }: ConsultantHomePageProps) {
  const { items } = useHomeFeed()
  const cards = [
    { label: 'Open comments', value: items.filter((item) => item.kind === 'comment').length, icon: MessageSquareText, colour: 'text-[#2479AF]', background: 'bg-[#EAF4FB]' },
    { label: 'Unresolved issues', value: items.filter((item) => item.kind === 'issue').length, icon: ShieldAlert, colour: 'text-[#B44A37]', background: 'bg-[#FFF0EE]' },
    { label: 'Active feature items', value: items.filter((item) => item.kind === 'feature').length, icon: Lightbulb, colour: 'text-[#A66C0C]', background: 'bg-[#FFF7E8]' },
    { label: 'Upcoming deadlines', value: items.filter((item) => item.kind === 'deadline').length, icon: CalendarClock, colour: 'text-[#087C72]', background: 'bg-[#EAF9F6]' },
  ]

  return (
    <div className="space-y-6 p-5 md:p-7">
      <section className="rounded-[24px] bg-[linear-gradient(105deg,#B5DFE9_0%,#CDEEE5_50%,#A9D3E0_100%)] px-7 py-8">
        <p className="text-xs font-bold tracking-[0.18em] text-[#087C72] uppercase">Home</p>
        <h1 className="mt-2 text-3xl font-extrabold text-[#0D1F3C]">Welcome back, {displayName}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#405A78]">Review comments, unresolved support items, planned features, news and upcoming survey deadlines in one place.</p>
      </section>
      <section className="grid grid-cols-4 gap-2 sm:gap-3 xl:gap-4" aria-label="Home action summary">
        {cards.map(({ label, value, icon: Icon, colour, background }) => (
          <Card key={label} className="border-[#DCE5EF] shadow-none">
            <CardContent className="flex min-w-0 items-center gap-2 p-3 sm:gap-3 sm:p-4 xl:gap-4 xl:p-5">
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg sm:size-9 xl:size-11 xl:rounded-xl ${background} ${colour}`}><Icon className="size-4 xl:size-5" /></span>
              <div className="min-w-0"><div className="text-xl font-extrabold text-[#0D1F3C] xl:text-2xl">{value}</div><div className="truncate text-[10px] text-[#7A8DA5] sm:text-xs xl:text-sm">{label}</div></div>
            </CardContent>
          </Card>
        ))}
      </section>
      <HomeNotificationFeed onNavigate={onNavigate} />
    </div>
  )
}
