<?php

include("../connection.php");

	if(isset($_POST['agree_submit']))
	{
	
	     $qr1="select * from t_agri_details where f_zone_id='$zfiid' and f_compan_name='$cid'";
	     $qrw=mysql_query($qr1);
		 $rs=mysql_num_rows($qrw);
		 if($rs<=0)
		 {
	        $weqry="select * from t_idgen where f_name='t_agri_details'";
			$weqr=mysql_query($weqry);
			$werow=mysql_fetch_array($weqr);
			$weid=$werow['f_id'];	
			$wewid=$weid+1;			
			
		 $wesql="insert into t_agri_details values('$wewid','$cid','$zfiid')";			
			$weitem=mysql_query($wesql) or die(mysql_error());

 		   if($weitem)
		   {
			 mysql_query("update t_idgen set f_id='$wewid' where f_name ='t_agri_details'");	
			 $res="Record Updated Successfully...";
		 
	
     	   $addrow=isset($_POST['addrow'])?$_POST['addrow']:'';
	       for($i=1;$i<=$addrow;$i++)

		   {
			$agqry="select * from t_idgen where f_name ='t_agre_weit'";
			$agqr=mysql_query($agqry);
			$agrow=mysql_fetch_array($agqr);
			$agid=$agrow['f_id'];	
			$agwid=$agid+1;			
			
			 $upsql="insert into t_agre_weit values('$agwid','$wewid','".$_POST['stuff_'.$i]."','".$_POST['weit_'.$i]."','".$_POST['rate_'.$i]."')";			
			$upitem=mysql_query($upsql) or die(mysql_error());

	        if($upitem)
		   {
			 mysql_query("update t_idgen set f_id='$agwid' where f_name ='t_agre_weit'");	
			 $res="Record Inserted Successfully...";
		    }
			}
		  }
		 }
		 else
		 {
	     $qr1="select * from t_agri_details where f_zone_id='$zfiid' and f_compan_name='$cid'";
	     $qrw=mysql_query($qr1);
		 $agrw=mysql_fetch_array($qrw);
		 $gid=$agrw['f_agid'];
     	   $addrow=isset($_POST['addrow'])?$_POST['addrow']:'';
	       for($i=1;$i<=$addrow;$i++)

		   {
			$agqry="select * from t_idgen where f_name ='t_agre_weit'";
			$agqr=mysql_query($agqry);
			$agrow=mysql_fetch_array($agqr);
			$agid=$agrow['f_id'];	
			$agwid=$agid+1;			
			
			 $upsql="insert into t_agre_weit values('$agwid','$gid','".$_POST['stuff_'.$i]."','".$_POST['weit_'.$i]."','".$_POST['rate_'.$i]."')";			
			$upitem=mysql_query($upsql) or die(mysql_error());

	        if($upitem)
		   {
			 mysql_query("update t_idgen set f_id='$agwid' where f_name ='t_agre_weit'");	
			 $res="Record Inserted Successfully...";
		    }
			/*}*/
		  }
	}	 
}
 ?>