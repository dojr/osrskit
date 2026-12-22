package gg.osrskit;

import net.runelite.client.RuneLite;
import net.runelite.client.externalplugins.ExternalPluginManager;

public class OSRSKitLauncher
{
    @SuppressWarnings("unchecked") // RuneLite accepts a generic plugin class vararg.
    public static void main(String[] args) throws Exception
    {
        ExternalPluginManager.loadBuiltin(OSRSKitPlugin.class);
        RuneLite.main(args);
    }
}
