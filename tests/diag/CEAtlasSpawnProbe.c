class CEAtlasSpawnRun : Managed
{
    string ProbeId;
    string EngineVersion;
    string WorldName;
    int Attempt;
    int GameTimeMs;
    bool SpawnAnalyzeStarted;
    bool CsvCopied;
    bool WorldObserved;
    int WorldItemsBefore;
    int WorldItemsAfter;
};

class CEAtlasSpawnProbe : Managed
{
    static int s_Attempt;

    static int CountTestItems()
    {
        // ATLAS_WORLD_OBSERVATION
        return -1;
    }

    static void Collect()
    {
        GetGame().GetCallQueue(CALL_CATEGORY_SYSTEM).CallLater(Measure, 1000, false);
    }

    static void Measure()
    {
        if (!GetGame().IsDedicatedServer())
            return;
        CEAtlasSpawnRun record = new CEAtlasSpawnRun;
        record.ProbeId = "ATLAS_PROBE_ID";
        s_Attempt++;
        record.Attempt = s_Attempt;
        record.GameTimeMs = GetGame().GetTime();
        GetGame().GetVersion(record.EngineVersion);
        record.WorldName = GetGame().GetWorldName();
        record.WorldItemsBefore = CountTestItems();
        record.WorldObserved = record.WorldItemsBefore >= 0;
        CEApi economy = GetCEApi();
        if (economy)
        {
            // ATLAS_BEFORE_SPAWN
            record.SpawnAnalyzeStarted = economy.SpawnAnalyze("*");
        }
        record.WorldItemsAfter = CountTestItems();
        // ATLAS_AFTER_SPAWN
        string prefix = "$profile:ce-atlas-spawn-" + record.ProbeId + "-" + record.Attempt.ToString();
        if (FileExist("$mission:storage_1/log/spawn_analyze.csv"))
            record.CsvCopied = CopyFile("$mission:storage_1/log/spawn_analyze.csv", prefix + ".csv");
        string error;
        if (!JsonFileLoader<CEAtlasSpawnRun>.SaveFile(prefix + ".json", record, error))
            Print("[CEAtlasSpawnProbe] save failed: " + error);
        else
            Print("[CEAtlasSpawnProbe] attempt=" + record.Attempt + " started=" + record.SpawnAnalyzeStarted + " copied=" + record.CsvCopied);
        if (s_Attempt < 3)
            GetGame().GetCallQueue(CALL_CATEGORY_SYSTEM).CallLater(Collect, 30000, false);
    }
};

void main()
{
    Hive economy = CreateHive();
    if (economy)
        economy.InitOffline();
    GetGame().GetCallQueue(CALL_CATEGORY_SYSTEM).CallLater(CEAtlasSpawnProbe.Collect, 15000, false);
}

Mission CreateCustomMission(string path)
{
    return new MissionServer();
}
