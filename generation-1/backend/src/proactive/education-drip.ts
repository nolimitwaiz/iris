import { db } from '../db/supabase.js';

const EDUCATION_TIPS = [
  "Did you know salt makes your body hold water? That's why keeping sodium under 1500mg a day is so important for your heart.",
  "Your water pill works best in the morning. Taking it later in the day might keep you up at night running to the bathroom.",
  "Weigh yourself at the same time each day — right after waking up, before eating. This gives the most accurate reading.",
  "If your weight goes up 2 or more pounds in a day, it usually means your body is holding extra fluid. Let Iris know right away.",
  "Swollen ankles or feet can be a sign your heart is working harder than it should. If you notice this, put your feet up and tell your care team.",
  "Taking all your medications every day — even when you feel fine — is one of the most important things you can do for your heart.",
  "Feeling short of breath when you do things you used to do easily? That's worth mentioning to your doctor. It helps them track how your heart is doing.",
  "Drinking too much fluid can be hard on your heart. Most heart failure patients should aim for about 6-8 cups of liquid per day. Ask your doctor about your specific limit.",
  "Exercise is actually good for your heart — even gentle walking helps. Start with what feels comfortable and build up slowly.",
  "Stress and worry are real things that affect your heart. If you're feeling overwhelmed, tell Iris or your doctor. There's help available.",
  "Know your numbers: your weight, your blood pressure, and how many pillows you need to sleep comfortably. These tell your doctor a lot.",
  "If you ever feel chest pain, severe shortness of breath, or like you might faint — call 911 right away. Don't wait.",
  "Getting a flu shot every year is extra important when you have heart failure. The flu can be much harder on your heart.",
  "You're not alone in this. Millions of people live well with heart failure by staying connected with their care team and taking care of themselves every day.",
];

export async function runEducationDrip(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  for (const patient of patients) {
    try {
      const today = new Date().toISOString().split('T')[0];

      // Only send to engaged patients (checked in yesterday)
      const recentCheckins = await db.getRecentCheckIns(patient.id, 2);
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const checkedInYesterday = recentCheckins.some((c: any) => c.created_at?.startsWith(yesterday));
      if (!checkedInYesterday) continue;

      // Check how many tips already sent
      const sentTips = await db.getProactiveEvents(patient.id, {
        eventType: 'education_tip',
      });
      const tipIndex = sentTips.length % EDUCATION_TIPS.length;

      // Check if already sent today
      const todayTips = sentTips.filter((e: any) => e.created_at?.startsWith(today));
      if (todayTips.length > 0) continue;

      const tip = EDUCATION_TIPS[tipIndex];

      await db.insertProactiveEvent({
        patient_id: patient.id,
        event_type: 'education_tip',
        priority: 'low',
        message_for_patient: `💡 Health tip: ${tip}`,
        trigger_reason: `Education drip day ${tipIndex + 1}`,
        status: 'pending',
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });

      console.log(`[EDUCATION] Tip ${tipIndex + 1} sent to ${patient.name}`);
    } catch (err: any) {
      console.error(`[EDUCATION] Error for ${patient.name}:`, err.message);
    }
  }
}
