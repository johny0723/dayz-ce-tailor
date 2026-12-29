class CEAtlasPointRecord : Managed
{
    string Scope;
    string Name;
    vector CEPosition;
    vector ObjectPosition;
    vector Orientation;
    vector LocalPoint;
    vector WorldPoint;
};

class CEAtlasProbeReport : Managed
{
    string Version;
    string WorldName;
    bool SpawnAnalyzeStarted;
    ref array<ref CEAtlasPointRecord> Samples = new array<ref CEAtlasPointRecord>;
    ref array<string> Missing = new array<string>;
};

class CEAtlasProbe : Managed
{
    static ref CEAtlasProbeReport s_Report;

    static void RecordPoint(string scope, string name, vector cePosition, Object obj, vector localPoint)
    {
        CEAtlasPointRecord record = new CEAtlasPointRecord;
        record.Scope = scope;
        record.Name = name;
        record.CEPosition = cePosition;
        record.ObjectPosition = obj.GetPosition();
        record.Orientation = obj.GetOrientation();
        record.LocalPoint = localPoint;
        record.WorldPoint = obj.ModelToWorld(localPoint);
        s_Report.Samples.Insert(record);
    }

    static void CheckGroup(string name, vector position, array<vector> points)
    {
        array<Object> objects = {};
        array<CargoBase> cargos = {};
        GetGame().GetObjectsAtPosition3D(position, 30, objects, cargos);
        Object closest;
        float distance = 900;
        foreach (Object obj : objects)
        {
            if (obj.GetType() != name)
                continue;
            float candidate = vector.DistanceSq(obj.GetPosition(), position);
            if (candidate < distance)
            {
                distance = candidate;
                closest = obj;
            }
        }
        if (!closest)
        {
            s_Report.Missing.Insert(name + " at " + position.ToString());
            return;
        }
        foreach (vector point : points)
            RecordPoint("world-ce-group", name, position, closest, point);
    }

    static void CheckSynthetic(vector orientation)
    {
        vector position = Vector(7500, 100, 7500);
        Object obj = GetGame().CreateObjectEx("Land_Shed_M1", position, ECE_KEEPHEIGHT | ECE_NOSURFACEALIGN | ECE_NOPERSISTENCY_WORLD);
        if (!obj)
        {
            s_Report.Missing.Insert("synthetic Land_Shed_M1");
            return;
        }
        obj.SetPosition(position);
        obj.SetOrientation(orientation);
        RecordPoint("synthetic-transform", "Land_Shed_M1", obj.GetPosition(), obj, Vector(0, 0, 0));
        RecordPoint("synthetic-transform", "Land_Shed_M1", obj.GetPosition(), obj, Vector(1, 0, 0));
        RecordPoint("synthetic-transform", "Land_Shed_M1", obj.GetPosition(), obj, Vector(0, 1, 0));
        RecordPoint("synthetic-transform", "Land_Shed_M1", obj.GetPosition(), obj, Vector(0, 0, 1));
        GetGame().ObjectDelete(obj);
    }

    static void Collect()
    {
        if (!GetGame().IsDedicatedServer())
            return;
        s_Report = new CEAtlasProbeReport;
        GetGame().GetVersion(s_Report.Version);
        s_Report.WorldName = GetGame().GetWorldName();
        CEApi economy = GetCEApi();
        if (economy)
        {
            economy.ExportProxyData();
            economy.ExportProxyProto();
            economy.EconomyLog(EconomyLogCategories.SAreaflags);
            s_Report.SpawnAnalyzeStarted = economy.SpawnAnalyze("*");
        }
        // ATLAS_CASES
        CheckSynthetic(Vector(0, 0, 0));
        CheckSynthetic(Vector(90, 0, 0));
        CheckSynthetic(Vector(35, 12, -7));
        CheckSynthetic(Vector(120, -15, 20));
        string error;
        if (!JsonFileLoader<CEAtlasProbeReport>.SaveFile("$profile:ce-atlas-reference.json", s_Report, error))
            Print("[CEAtlasProbe] failed: " + error);
        else
            Print("[CEAtlasProbe] reference saved; samples=" + s_Report.Samples.Count());
    }
};

void main()
{
    Hive economy = CreateHive();
    if (economy)
        economy.InitOffline();
    GetGame().GetCallQueue(CALL_CATEGORY_SYSTEM).CallLater(CEAtlasProbe.Collect, 60000, false);
}

Mission CreateCustomMission(string path)
{
    return new MissionServer();
}
