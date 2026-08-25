<?php
include('../connection.php');

if(isset($_REQUEST['savetrack']))
{
 $awno=$_REQUEST['id'];
  
  $selqry="select * from t_idgen where f_name='t_tracking'";
  $resq=mysql_query($selqry);
  $r=mysql_fetch_array($resq);
  $id=$r['f_id'];
  
  $gen_id=$id+1;

  $dateentry=$_REQUEST['tdat'];
  $tme=$_REQUEST['ttime'];
  $locatn=$_REQUEST['loca'];
  $dat=$_REQUEST['statu'];
  $sine=$_REQUEST['sign'];
   $frwno=$_REQUEST['frwno'];
   $frwsit=$_REQUEST['frwsit'];
   $shid=$_REQUEST['shid'];
  
    $inquery="insert into t_transac_details values('$gen_id','$awno','$dateentry','$tme','$locatn','$dat','$sine')";
    $inqry=mysql_query($inquery);
   if($inqry)
    {
      mysql_query("update t_idgen set f_id='$gen_id' where f_name='t_tracking' ");
	  $res1 ="Record Inserted successfully";
	  echo $update = "update t_ship_details set f_fwd_no='$frwno',f_site='$frwsit' where f_ship_id='$shid'";
	  $qry = mysql_query($update);
	   @header("location:tracking.php?pid=$_REQUEST[pid]");
   }
  else
   {
      $res1 ="Record is failed to submit";
   }
     
}
?>