"use client";

import { useState } from "react";

type Tip = {
  title: string;
  body: string;
  links?: { label: string; href: string }[];
};

const education: Record<"Cats" | "Dogs", { care: Tip[]; behavior: Tip[] }> = {
  Cats: {
    care: [
      {
        title: "Bottle babies and orphaned kittens",
        body: "Bottle babies need a reliable heat source, frequent age-appropriate feeds, help eliminating, and close weight monitoring. Ask Safe Haven for hands-on training and an individual feeding plan before accepting a bottle baby. Use the exact kitten milk replacer (KMR) and mixing instructions provided, never cow’s milk. Warm a chilled kitten before feeding and feed belly-down, never on its back. Keep a written log of feeds, urine/stool, and daily weight; contact Safe Haven promptly if a kitten is cold, weak, will not eat, has trouble breathing, or is not gaining as expected.",
        links: [
          { label: "KMR on Amazon", href: "https://www.amazon.com/s?k=kitten+milk+replacer+KMR" },
          { label: "Best Friends: kitten fostering", href: "https://bestfriends.org/pet-care-resources/kitten-fostering" },
        ],
      },
      {
        title: "Pregnant cats and mother cats with kittens",
        body: "Prepare a quiet, warm room with a private nesting area, food, water, and litter nearby. Give the mother and kittens privacy while checking them as directed. Contact Safe Haven promptly if the mother seems unwell, stops caring for the kittens, or you are concerned about labor or a kitten.",
        links: [{ label: "Best Friends: fostering moms and kittens", href: "https://bestfriends.org/pet-care-resources/fostering-moms-and-kittens" }],
      },
      {
        title: "Kittens growing, weaning, and socializing",
        body: "Keep kittens in a safe, easy-to-clean space and offer gentle, positive experiences with people, play, litter, and age-appropriate food. Let kittens set the pace for handling. Ask Safe Haven about age-specific feeding, weaning, vaccines, and when to introduce them to other animals.",
        links: [{ label: "ASPCA: kitten fostering basics", href: "https://www.aspca.org/news/dont-fall-fake-mews-get-fun-facts-about-fostering-kittens" }],
      },
      {
        title: "Senior cats",
        body: "Make food, water, bedding, and a low-entry litter box easy to reach. If crouching seems uncomfortable, ask Safe Haven whether a raised bowl would help. Pet steps or a stable ramp can make favorite resting spots easier to reach; use a non-slip surface and keep essential resources accessible without jumping. Share changes in appetite, drinking, litter habits, comfort, or mobility with Safe Haven rather than changing food or medication on your own.",
        links: [{ label: "International Cat Care: home adjustments for mobility", href: "https://icatcare.org/resources/cat-carer-guide-changes-to-the-home-environment.pdf" }],
      },
      {
        title: "Cats recovering from surgery or illness",
        body: "Follow the written discharge instructions for activity, medication, feeding, and follow-up. Contact Safe Haven if you notice a change or are unsure whether recovery is on track. Do not give extra medication or alter activity limits without approval.",
        links: [{ label: "Best Friends: cat foster care manual", href: "https://bestfriends.org/pet-care-resources/cat-foster-care-manual" }],
      },
    ],
    behavior: [
      {
        title: "Play safely with toys, not hands",
        body: "Use a wand toy or toss a soft toy so your cat can stalk, chase, pounce, and catch it. Letting the cat catch the toy makes play more satisfying. Keep fingers and toes out of the game so the cat learns that hands are for gentle interaction, not prey. If play gets rough, pause and offer an appropriate toy. Put away strings and wand toys after supervised play.",
        links: [{ label: "FelineVMA: environmental needs and play", href: "https://catvets.com/wp-content/uploads/2026/02/FelineVMA-Environmental-Needs-2026-PrintFormat.pdf" }],
      },
      {
        title: "Make play rewarding, including with laser toys",
        body: "Physical toys that can be caught are a good first choice. A laser dot cannot be caught, which may leave some cats frustrated; if you use one, keep it away from eyes and finish by directing the cat to a toy or treat they can catch. Stop using it if your cat seems distressed or starts fixating on lights or shadows.",
        links: [
          { label: "Ohio State Indoor Pet Initiative: play and activity", href: "https://indoorpet.osu.edu/cats/problem-solving/increasing-activity" },
          { label: "AAFP: feline behavior guidelines", href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11292941/" },
        ],
      },
      {
        title: "Build a calm, predictable routine",
        body: "A steady pattern for meals, cleaning, play, and quiet time helps cats know what to expect. It does not need to happen at the exact same minute; a familiar rhythm and calm, positive interactions matter. Offer a safe hiding place and a comfortable perch, and let the cat choose when to approach. Follow the placement-specific plan if it differs.",
        links: [{ label: "FelineVMA: predictable interactions and behavior", href: "https://catvets.com/resource/training-techniques-for-addressing-undesirable-behaviors/" }],
      },
      {
        title: "Support natural scratching and hiding",
        body: "Scratching, climbing, and hiding are normal cat behaviors. Offer a sturdy scratcher and a quiet covered retreat, and place them where the cat can use them without being disturbed. Reward use of the scratcher with play or praise; avoid punishment, which can increase fear and stress. Ask Safe Haven before changing room setup or introducing the foster to other pets.",
        links: [{ label: "FelineVMA: creating a cat-friendly environment", href: "https://catvets.com/wp-content/uploads/2026/02/FelineVMA-Environmental-Needs-2026-PrintFormat.pdf" }],
      },
      {
        title: "Shy or fearful cats",
        body: "Start with a quiet room, predictable routine, and a covered hiding place. Sit calmly nearby and let the cat choose when to approach. Use food or play to build positive associations; don’t pull a cat from hiding or force contact. Ask Safe Haven for a behavior plan if fear persists or worsens.",
        links: [{ label: "Best Friends: enrichment for shy cats", href: "https://bestfriends.org/network/resources-tools/enrichment-shelter-cats" }],
      },
    ],
  },
  Dogs: {
    care: [
      {
        title: "Puppies",
        body: "Puppies need age-appropriate food, frequent potty breaks, sleep, and gentle positive experiences. Follow Safe Haven’s exact feeding, vaccine, parasite-control, and infection-control plan. Ask before taking a puppy into public places or introducing them to unfamiliar animals, since safe socialization must be balanced with health precautions.",
        links: [{ label: "UW-Madison Shelter Medicine: puppy socialization", href: "https://sheltermedicine.wisc.edu/library/resources/puppy-socialization" }],
      },
      {
        title: "Adult dogs settling into a foster home",
        body: "Set up a quiet indoor resting space and keep food, water, and potty access predictable. A new dog may need time to decompress, so keep the first days calm and avoid a busy schedule or introductions to visitors and pets. Follow the placement plan for exercise, leash use, and introductions.",
        links: [{ label: "Best Friends: dog foster care", href: "https://bestfriends.org/pet-care-resources/dog-foster-care-manual" }],
      },
      {
        title: "Senior dogs",
        body: "Make resting, eating, drinking, and going outside easy and safe. Non-slip paths, a supportive bed, and an accessible route to potty breaks can help. Ask Safe Haven before using stairs or changing exercise, and report changes in mobility, appetite, comfort, or bathroom habits.",
        links: [{ label: "Best Friends: caring for senior dogs", href: "https://bestfriends.org/pet-care-resources/caring-senior-dogs" }],
      },
      {
        title: "Dogs recovering from surgery or illness",
        body: "Follow the written discharge instructions for activity, medication, feeding, wound checks, and follow-up. Use only approved medication and prevent licking or activity as directed. Contact Safe Haven promptly about worsening pain, bleeding, discharge, appetite changes, or anything that concerns you.",
        links: [{ label: "Best Friends: dog foster care", href: "https://bestfriends.org/pet-care-resources/dog-foster-care-manual" }],
      },
    ],
    behavior: [
      {
        title: "Give a new dog time and a steady routine",
        body: "A calm, repeatable rhythm for meals, potty breaks, walks, rest, and play helps a dog learn what to expect. Keep the first days low-key and provide a quiet place to retreat. Build activity and new experiences gradually, following Safe Haven’s placement guidance.",
        links: [{ label: "Best Friends: dog foster care", href: "https://bestfriends.org/pet-care-resources/dog-foster-care-manual" }],
      },
      {
        title: "Notice body language and give space",
        body: "Dogs communicate discomfort in different ways. Turning away, lip licking, yawning, a tucked tail, crouching, freezing, or trying to leave can be signs of stress, especially when several appear together. Pause, create space, and let the dog choose whether to re-engage. Don’t force greetings or punish a growl; contact Safe Haven for guidance.",
        links: [{ label: "ASPCA: dog bite prevention and body language", href: "https://www.aspca.org/pet-care/dog-care/dog-bite-prevention" }],
      },
      {
        title: "Use rewards to teach and redirect",
        body: "Notice and reward behaviors you want to see, such as settling on a bed or walking beside you. Redirect chewing to an approved toy and ask Safe Haven for help with behaviors that feel difficult. Avoid yelling or physical punishment, which can increase fear and make behavior harder to understand.",
        links: [{ label: "Best Friends: positive reinforcement training", href: "https://bestfriends.org/pet-care-resources/positive-reinforcement-dog-training" }],
      },
      {
        title: "Keep walks, doors, and introductions safe",
        body: "Use the leash, harness, gates, and door procedures provided for the placement. Do not allow off-leash outings or introductions with other animals unless Safe Haven has approved the plan. Keep greetings gradual, supervised, and easy to end, and ask for help before a situation feels unsafe.",
        links: [{ label: "Best Friends: dog foster care", href: "https://bestfriends.org/pet-care-resources/dog-foster-care-manual" }],
      },
    ],
  },
};

type Resource = { id: string; title: string; linkUrl?: string; linkLabel?: string; description?: string };

export default function FosterEducation({ additionalResources = [] }: { additionalResources?: Resource[] }) {
  const [species, setSpecies] = useState<"Cats" | "Dogs">("Cats");
  const [openTip, setOpenTip] = useState<string | null>(null);
  const groups = education[species];

  return (
    <section className="rounded-3xl border bg-white p-7 shadow-sm">
      <div className="mb-6 flex items-center gap-3">
        <h2 className="text-2xl font-bold">Foster Family Tips and Education</h2>
      </div>
      <p className="mb-5 max-w-3xl text-sm text-muted-foreground">
        Choose cats or dogs to explore practical care and behavior tips. Follow the individual instructions Safe Haven provides for each animal.
      </p>
      <div className="mb-7 inline-flex rounded-full border bg-slate-50 p-1" role="group" aria-label="Choose foster education topics">
        {(["Cats", "Dogs"] as const).map((choice) => (
          <button
            key={choice}
            type="button"
            onClick={() => { setSpecies(choice); setOpenTip(null); }}
            aria-pressed={species === choice}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition ${species === choice ? "bg-primary text-white shadow-sm" : "text-foreground hover:bg-white"}`}
          >
            {choice}
          </button>
        ))}
      </div>
      <div className="grid gap-8 lg:grid-cols-2">
        {([
          ["Care by age, stage & health", groups.care],
          ["Behavior & enrichment", groups.behavior],
        ] as const).map(([heading, tips]) => (
          <div key={heading}>
            <h3 className="mb-3 text-lg font-bold">{heading}</h3>
            <div className="space-y-3">
              {tips.map((tip) => {
                const id = `${species}:${tip.title}`;
                const isOpen = openTip === id;
                return (
                  <div key={id} className="rounded-xl border border-orange-200">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-4 p-4 text-left font-semibold"
                      aria-expanded={isOpen}
                      onClick={() => setOpenTip(isOpen ? null : id)}
                    >
                      <span>{tip.title}</span>
                      <span aria-hidden="true" className="text-primary">{isOpen ? "−" : "+"}</span>
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4">
                        <p className="text-sm leading-6 text-muted-foreground">{tip.body}</p>
                        {tip.links && <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">{tip.links.map((link) => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary hover:underline">{link.label}</a>)}</div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {additionalResources.length > 0 && (
        <div className="mt-7 border-t pt-5">
          <h3 className="text-base font-semibold">Additional foster resources</h3>
          <ul className="mt-3 space-y-2">
            {additionalResources.map((resource) => (
              <li key={resource.id} className="text-sm text-muted-foreground">
                {resource.linkUrl ? (
                  <a href={resource.linkUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">{resource.linkLabel || resource.title}</a>
                ) : <span className="font-semibold text-foreground">{resource.title}</span>}
                {resource.description && <span>: {resource.description}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
