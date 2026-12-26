import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getToken, useCurrentUser } from '../../../services/authService'
import { selectSubscriptionPlan } from '../../../services/subscriptionService'
import { getCurrentPlanId } from '../../../utils/subscription'
import { pricingStyles } from './PricingSection.styles'

const PLANS = [
  {
    id: 'free',
    limit: 3,
    name: 'Free',
    price: '$0',
    period: '',
    description: 'For exploring DevPilot AI and turning your first ideas into structured projects.',
    features: ['3 website generations', 'Project dashboard', 'Generated project export'],
    action: 'Select Free',
  },
  {
    id: 'pro',
    limit: 10,
    name: 'Pro',
    price: '$19',
    period: '/ month',
    description: 'For developers who want more room to shape and continue project context.',
    features: ['10 website generations', 'Everything in Free', 'More room to build and iterate'],
    action: 'Select Pro',
    featured: true,
  },
  {
    id: 'team',
    limit: 20,
    name: 'Team',
    price: '$49',
    period: '/ month',
    description: 'For teams evaluating a future professional DevPilot AI workflow.',
    features: ['20 website generations', 'Everything in Pro', 'Highest generation limit'],
    action: 'Select Team',
  },
]

const REVEAL_EASE = [0.16, 1, 0.3, 1]

function PricingCard({ plan, progress, index, shouldReduceMotion, currentPlan, onPlanAction }) {
  const start = 0.2 + index * 0.12
  const end = start + 0.32
  const opacity = useTransform(progress, [start, end], [0, 1])
  const y = useTransform(progress, [start, end], [34, 0])
  const scale = useTransform(progress, [start, end], [0.96, 1])

  return (
    <motion.div
      className={pricingStyles.motionShell}
      style={shouldReduceMotion ? undefined : { opacity, y, scale }}
      transition={{ duration: 0.5, ease: REVEAL_EASE }}
    >
      <article className={`${pricingStyles.card} ${plan.featured ? pricingStyles.featuredCard : ''}`}>
        {plan.featured && (
          <span className={pricingStyles.badge}>
            Most popular
          </span>
        )}

        <div className={pricingStyles.intro}>
          <p className={`${pricingStyles.eyebrow} ${pricingStyles.planName}`}>{plan.name}</p>
          <div className={pricingStyles.priceRow}>
            <span className={pricingStyles.price}>
              {plan.price}
            </span>
            {plan.period && <span className={pricingStyles.period}>{plan.period}</span>}
          </div>
          <p className={pricingStyles.description}>{plan.description}</p>
        </div>

        <ul className={pricingStyles.featureList}>
          {plan.features.map((feature) => (
            <li
              className={pricingStyles.featureItem}
              key={feature}
            >
              {feature}
            </li>
          ))}
        </ul>

        <button type="button" disabled={currentPlan === plan.id} aria-label={currentPlan === plan.id ? `${plan.name} is your current plan` : `Select ${plan.name} plan`} className={`${pricingStyles.cardCta} ${plan.featured ? pricingStyles.featuredCta : ''} disabled:cursor-default disabled:opacity-60`} onClick={() => onPlanAction(plan)}>
          {currentPlan === plan.id ? 'Current plan' : plan.action}
        </button>
      </article>
    </motion.div>
  )
}

export default function PricingSection({ headingLevel: Heading = 'h2' }) {
  const sectionRef = useRef(null)
  const shouldReduceMotion = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start 0.92', 'start 0.25'] })
  const headerOpacity = useTransform(scrollYProgress, [0, 0.32], [0, 1])
  const headerY = useTransform(scrollYProgress, [0, 0.32], [24, 0])
  const navigate = useNavigate()
  const location = useLocation()
  const user = useCurrentUser()
  const currentPlan = getCurrentPlanId(user)
  const [selectedPlan, setSelectedPlan] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const plan = PLANS.find((item) => item.id === location.state?.selectedPlanId)
    if (plan) setSelectedPlan(plan)
  }, [location.state?.selectedPlanId])

  function requestPlanSelection(plan) {
    setError('')
    setNotice('')
    if (!getToken() || !user) {
      navigate('/login', { state: { from: location.pathname, selectedPlanId: plan.id } })
      return
    }
    setSelectedPlan(plan)
  }

  async function confirmPlanSelection() {
    if (!selectedPlan || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await selectSubscriptionPlan(selectedPlan.id)
      setNotice(result.message)
      setSelectedPlan(null)
    } catch (selectionError) {
      setError(selectionError.message || 'Unable to select this plan.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      id="pricing"
      ref={sectionRef}
      className={pricingStyles.section}
      aria-labelledby="pricing-heading"
    >
      <div className={pricingStyles.container}>
        <motion.div
          className={pricingStyles.header}
          style={shouldReduceMotion ? undefined : { opacity: headerOpacity, y: headerY }}
        >
          <p className={`${pricingStyles.eyebrow} ${pricingStyles.headerEyebrow}`}>Pricing</p>
          <Heading
            id="pricing-heading"
            className={pricingStyles.heading}
          >
            Build more. Pay less.
          </Heading>
          <p className={pricingStyles.subheading}>
            Choose a plan to set your website generation limit. Plan selection does not take payment.
          </p>
        </motion.div>

        <div className={pricingStyles.grid}>
          {PLANS.map((plan, index) => (
            <PricingCard
              key={plan.name}
              plan={plan}
              progress={scrollYProgress}
              index={index}
              shouldReduceMotion={shouldReduceMotion}
              currentPlan={currentPlan}
              onPlanAction={requestPlanSelection}
            />
          ))}
        </div>
        {notice && <p className="mt-6 text-center text-sm text-green-800" role="status">{notice}</p>}
        {selectedPlan && <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setSelectedPlan(null) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="select-plan-title" className="w-full max-w-md rounded-2xl bg-white p-6 text-left shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#73736e]">Plan selection</p>
            <h2 id="select-plan-title" className="mt-2 text-2xl font-semibold">Choose {selectedPlan.name}</h2>
            <p className="mt-3 text-sm leading-6 text-[#60605c]">This sets your account limit to {selectedPlan.limit} completed website generations. No payment is taken.</p>
            {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button type="button" disabled={busy} onClick={confirmPlanSelection} className="min-h-11 rounded-xl bg-[#171717] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Confirm selection'}</button>
              <button type="button" disabled={busy} onClick={() => setSelectedPlan(null)} className="min-h-11 rounded-xl border border-[#d9d9d4] px-4 py-3 text-sm font-medium disabled:opacity-60">Go back</button>
            </div>
          </section>
        </div>}
      </div>
    </section>
  )
}
