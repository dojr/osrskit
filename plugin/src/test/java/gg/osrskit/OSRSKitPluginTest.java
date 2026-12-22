package gg.osrskit;

import com.google.gson.Gson;
import com.google.inject.Guice;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.List;
import net.runelite.client.RuneLite;
import net.runelite.client.plugins.Plugin;
import net.runelite.client.plugins.PluginDescriptor;
import net.runelite.client.plugins.PluginManager;
import org.junit.Test;
import static org.junit.Assert.*;
import static org.mockito.Mockito.*;

public class OSRSKitPluginTest
{
    @PluginDescriptor(name = "Loot Logger")
    static class Loot extends Plugin {}

    @PluginDescriptor(name = "Bank")
    static class Bank extends Plugin {}

    @PluginDescriptor(name = "Internal", hidden = true)
    static class Hidden extends Plugin {}

    @Test
    public void exportsOnlyVisibleStatesAndReplacesChangedSnapshots() throws Exception
    {
        PluginManager manager = mock(PluginManager.class);
        Plugin loot = new Loot();
        Plugin bank = new Bank();
        when(manager.getPlugins()).thenReturn(List.of(loot, new Hidden(), bank));
        when(manager.isPluginEnabled(bank)).thenReturn(true);
        OSRSKitPlugin plugin = OSRSKitPlugin.class.getConstructor().newInstance();
        Guice.createInjector(binder -> {
            binder.bind(PluginManager.class).toInstance(manager);
            binder.bind(Gson.class).toInstance(new Gson());
        }).injectMembers(plugin);
        Path file = RuneLite.PLUGIN_DATA.resolve("osrskit/plugins.json");
        assertTrue(file.startsWith(Path.of("build/test-home").toAbsolutePath()));
        Files.deleteIfExists(file);
        plugin.refresh();
        assertEquals("[{\"name\":\"Bank\",\"enabled\":true},{\"name\":\"Loot Logger\",\"enabled\":false}]", Files.readString(file));
        FileTime initial = FileTime.fromMillis(100000);
        Files.setLastModifiedTime(file, initial);
        plugin.refresh();
        assertEquals(initial, Files.getLastModifiedTime(file));
        when(manager.isPluginEnabled(loot)).thenReturn(true);
        plugin.refresh();
        assertTrue(Files.readString(file).contains("\"Loot Logger\",\"enabled\":true"));
    }
}
