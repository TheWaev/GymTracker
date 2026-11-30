import { PublicPage } from '../components/PublicPage';
import { usePublicConfig } from '../publicConfig';

const UPDATED = '30 November 2026';

// Draft privacy policy written from what the app and server actually do. Review it before publishing.
export function Privacy() {
  const { operator, privacy_contact } = usePublicConfig();
  const who = operator || 'the person or organisation that runs this server';
  return (
    <PublicPage title="Privacy policy">
      <h1>Privacy policy</h1>
      <p className="muted">RepFoundry · last updated {UPDATED}</p>

      <h2>Who we are</h2>
      <p>RepFoundry is run by {who}. Your data is stored on a server they run, not by a third-party cloud service.
        {privacy_contact && <> For anything about your data, email <a href={`mailto:${privacy_contact}`}>{privacy_contact}</a>.</>}</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Your account:</strong> username, display name, your password (stored only as a one-way scrypt hash, never in plain text), weight unit, and height if you add it.</li>
        <li><strong>Google or Apple sign-in</strong>, if you use it: the account id that provider gives us, and the email address and name they share. We never see your Google or Apple password.</li>
        <li><strong>Workouts:</strong> dates and times, the machines and exercises you log, and for each set the weight, reps, set type, effort (RPE) and notes. For cardio: time, distance, level, calories and average heart rate, if you enter them.</li>
        <li><strong>Body measurements:</strong> weigh-ins (weight, date and any note) and your height, used to work out your BMI.</li>
        <li><strong>Machine setup notes</strong> you write, such as seat positions.</li>
        <li><strong>Profile picture</strong>, if you add one. The app shrinks it to a small square on your device first, which also
          removes hidden photo details such as where it was taken.</li>
        <li><strong>About you</strong>, if you choose to answer: your age band (such as 25–34), the region you live in (such as
          Scotland), your gender, and how long you have been training. Every question can be left as "Prefer not to say".</li>
        <li><strong>Technical data:</strong> a sign-in token kept on your device, and your IP address, which the server uses briefly to limit repeated wrong passwords and which may appear in its logs.</li>
      </ul>

      <h2>Health information</h2>
      <p>Body weight, BMI and heart rate are health information. You choose whether to enter them, and they are used only to show
        your own progress back to you. Nothing in the app is medical advice.</p>

      <h2>The camera</h2>
      <p>The camera is used only to read the QR codes on gym machines. Scanning happens on your device; no photos or video are uploaded.
        If you take a photo of a code, it is read on your device and then discarded.</p>

      <h2>How we use it</h2>
      <p>To run the app for you: your workout history, personal bests, insights and charts. We do not sell your data, show
        adverts, use third-party analytics or tracking tools, or share your data with anyone else.</p>
      <p>Your "about you" answers are also used, with your consent, for statistics about who uses RepFoundry: for example how
        many members are in each age band, and how active each group is. The people who run the server only see these as totals
        for groups of 5 or more people, never anyone's individual answers. The answers stay linked to your account so you can
        change or clear them in <strong>Settings → About you</strong> at any time, which withdraws your consent; they are
        deleted with your account.</p>
      <p>When you scan a Precor machine the app doesn't know yet, the server looks the machine up with Precor and its video host
        Wistia. Only the machine's code is sent, never anything about you.</p>

      <h2>Who can see your data</h2>
      <p>Your workouts, sets, weigh-ins, height, setup notes, profile picture and "about you" answers are private to your account.
        Statistics about members only ever show groups of 5 or more people. The list of machines and exercises is shared
        by everyone on the server, including any you add, but it doesn't show who added them. The people who run the server can access
        the database to keep it working.</p>

      <h2>Security</h2>
      <p>The app talks to the server over an encrypted HTTPS connection. Passwords are hashed, and repeated wrong passwords are slowed down.</p>

      <h2>How long we keep it, and deleting it</h2>
      <p>Your data is kept until you delete your account. Deleting it removes your account and everything listed above straight away.
        Do it in the app under <strong>Settings → Delete my account</strong>, or on the web at <a href="/delete-account">/delete-account</a>.
        Machines you added to the shared list stay, without your name.</p>

      <h2>Your rights</h2>
      <p>You can see and correct your data in the app. You can also ask for a copy of it, ask us to correct or delete it, or complain to
        the Information Commissioner's Office (ico.org.uk).{privacy_contact && <> Contact <a href={`mailto:${privacy_contact}`}>{privacy_contact}</a>.</>}</p>

      <h2>Children</h2>
      <p>RepFoundry is meant for adults and isn't directed at children.</p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes too.</p>
    </PublicPage>
  );
}
