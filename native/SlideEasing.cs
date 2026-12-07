internal enum SlideEasing
{
    LinearIn, LinearOut, LinearInOut,
    SineIn, SineOut, SineInOut,
    CubicIn, CubicOut, CubicInOut,
    BounceIn, BounceOut, BounceInOut,
    BackIn, BackOut, BackInOut,
}

internal static class SlideCurves
{
    public static double Evaluate(SlideEasing easing, double progress)
    {
        if (progress is <= 0 or >= 1) return progress;

        return easing switch
        {
            SlideEasing.SineIn => SineIn(progress),
            SlideEasing.SineOut => 1 - SineIn(1 - progress),
            SlideEasing.SineInOut => InOut(SineIn, progress),
            SlideEasing.CubicIn => CubicIn(progress),
            SlideEasing.CubicOut => 1 - CubicIn(1 - progress),
            SlideEasing.CubicInOut => InOut(CubicIn, progress),
            SlideEasing.BounceIn => BounceIn(progress),
            SlideEasing.BounceOut => BounceOut(progress),
            SlideEasing.BounceInOut => InOut(BounceIn, progress),
            SlideEasing.BackIn => BackIn(progress),
            SlideEasing.BackOut => 1 - BackIn(1 - progress),
            SlideEasing.BackInOut => InOut(BackInForInOut, progress),
            _ => progress,
        };
    }

    private static double InOut(Func<double, double> easeIn, double progress) =>
        progress < 0.5 ? easeIn(2 * progress) / 2 : 1 - easeIn(2 * (1 - progress)) / 2;

    private static double SineIn(double progress) => 1 - Math.Cos(Math.PI * progress / 2);
    private static double CubicIn(double progress) => progress * progress * progress;
    private static double BackIn(double progress) => progress * progress * (2.70158 * progress - 1.70158);
    private static double BackInForInOut(double progress) => progress * progress * (3.5949095 * progress - 2.5949095);
    private static double BounceIn(double progress) => 1 - BounceOut(1 - progress);

    private static double BounceOut(double progress)
    {
        const double scale = 7.5625;
        const double period = 2.75;
        if (progress < 1 / period) return scale * progress * progress;
        if (progress < 2 / period)
        {
            progress -= 1.5 / period;
            return scale * progress * progress + 0.75;
        }
        if (progress < 2.5 / period)
        {
            progress -= 2.25 / period;
            return scale * progress * progress + 0.9375;
        }
        progress -= 2.625 / period;
        return scale * progress * progress + 0.984375;
    }
}
