import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CameraIcon } from "@/components/icons";
import { contactDetails } from "@/lib/contact";

export const metadata: Metadata = {
  title: "About us",
  description:
    "Zetheon is a free map of India’s wildlife, made by the people who see it. Find out how it works and how to reach us.",
};

const STEPS = [
  {
    title: "Take or choose a photo",
    text: "Take it live in Zetheon, or pick one from your gallery. We read when and where it was taken from the photo itself.",
  },
  {
    title: "Find out what it is",
    text: "Our AI suggests what it is, how sure it is, and how threatened the species is. You don’t need an account for this.",
  },
  {
    title: "Add it to the map",
    text: "If you like, log in and share it. Your sighting shows others what lives where, and when.",
  },
  {
    title: "People agree on the name",
    text: "Others can suggest names too. When enough people agree, the record says so.",
  },
];

const VALUES = [
  {
    title: "Honest records",
    text: "Every record says how sure its name is, and where its time and place came from. A guess never passes for a fact.",
  },
  {
    title: "Wildlife comes first",
    text: "Threatened species are only ever shown at an approximate spot, so nobody can use Zetheon to find a nest or a den.",
  },
  {
    title: "Free and open",
    text: "Zetheon is free for everyone, and builds on open data from iNaturalist and Wikipedia.",
  },
];

export default function AboutPage() {
  return (
    <>
      <section className="bg-deep text-white">
        <div className="shell py-16 sm:py-24">
          <h1 className="type-wide max-w-4xl text-[2.4rem] sm:text-6xl">
            A map of India’s wildlife, made by the people who see it
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-white/85 sm:text-xl">
            Zetheon helps you find out what lives around you. Show it a photo of an animal or plant
            and learn what it is, then add it to the map so others can learn from it too.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/identify" className="button-primary">
              <CameraIcon className="size-5" />
              Identify a photo
            </Link>
            <Link
              href="/map"
              className="inline-flex items-center rounded-control border border-white/45 px-5 py-3 leading-none font-semibold text-white hover:bg-white/10"
            >
              Explore the map
            </Link>
          </div>
        </div>
      </section>

      <div className="shell space-y-20 py-16 sm:py-20">
        <section aria-labelledby="how-it-works">
          <h2 id="how-it-works" className="type-wide text-[1.7rem] sm:text-4xl">
            How it works
          </h2>
          <ol
            role="list"
            className="mt-8 grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4"
          >
            {STEPS.map((step, index) => (
              <li key={step.title} className="border-t-2 border-primary pt-4">
                <span aria-hidden="true" className="type-wide text-3xl text-primary">
                  {index + 1}
                </span>
                <h3 className="mt-2 text-xl font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-soft">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="what-we-care-about"
          className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
        >
          <h2 id="what-we-care-about" className="type-wide text-[1.7rem] sm:text-4xl">
            What we care about
          </h2>
          <div className="max-w-2xl">
            <dl className="space-y-6 text-lg">
              {VALUES.map((value) => (
                <div key={value.title}>
                  <dt className="font-semibold">{value.title}</dt>
                  <dd className="mt-1 text-soft">{value.text}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-lg">
              <Link href="/about/records" className="text-link">
                How records work
              </Link>
            </p>
          </div>
        </section>

        <section
          aria-labelledby="find-your-people"
          className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
        >
          <h2 id="find-your-people" className="type-wide text-[1.7rem] sm:text-4xl">
            Find your people
          </h2>
          <div className="max-w-2xl text-lg">
            <p>
              Join a community of birders, butterfly watchers, or anyone curious about the nature
              near them. Share what you’ve found, ask questions and learn from each other.
            </p>
            <Link href="/communities" className="button-quiet mt-6">
              Browse communities
            </Link>
          </div>
        </section>
      </div>

      <section id="contact" aria-labelledby="contact-us" className="scroll-mt-20 bg-tint">
        <div className="shell grid gap-x-12 gap-y-6 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <h2 id="contact-us" className="type-wide text-[1.7rem] sm:text-4xl">
              Contact us
            </h2>
            <p className="mt-3 max-w-md text-lg text-soft">
              Questions, ideas, or want to work with us? We’d love to hear from you.
            </p>
          </div>
          <div className="max-w-2xl text-lg">
            <Suspense>
              <ContactDetails />
            </Suspense>
          </div>
        </div>
      </section>
    </>
  );
}

/** Read from .env as the page is served, so changing them needs no rebuild. */
async function ContactDetails() {
  await connection();
  const contact = contactDetails();
  const ways = [
    contact.email && { label: "Email", value: contact.email, href: `mailto:${contact.email}` },
    contact.phone && { label: "Phone", value: contact.phone.label, href: contact.phone.href },
    contact.instagram && {
      label: "Instagram",
      value: contact.instagram.label,
      href: contact.instagram.href,
    },
  ].filter((way) => !!way);

  return (
    <>
      {ways.length > 0 && (
        <dl className="divide-y divide-line border-y border-line">
          {ways.map((way) => (
            <div key={way.label} className="grid gap-x-6 py-4 sm:grid-cols-[8rem_1fr]">
              <dt className="text-soft">{way.label}</dt>
              <dd className="min-w-0 break-words">
                <a className="text-link" href={way.href}>
                  {way.value}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className={ways.length > 0 ? "mt-6" : undefined}>
        Spotted something wrong on a sighting? Press <strong>Report</strong> on its page and our
        team will take a look.
      </p>
    </>
  );
}
