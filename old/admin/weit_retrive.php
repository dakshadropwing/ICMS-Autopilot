<?php 
header ("Content-type:text/xml");
include("../connection.php");
        $wid=$_GET['wid'];
		$vid=$_GET['vid'];
		$did=$_GET['did'];

        
	 $qry1="Select * from t_dest_new where  f_vname='$vid' and f_destname='$did'" ;
		 $sql=mysql_query($qry1);
		 $rws=mysql_fetch_array($sql);
	     $agid=$rws['f_did'];
		if(qry1)
		{
		    $re="select * from t_weight_new  where f_did='$agid' and f_weight='$wid'";
		      $s=mysql_query($re);
		 $r=mysql_fetch_array($s);
	     echo $r['f_rate'];
		  }
	 
				
?>